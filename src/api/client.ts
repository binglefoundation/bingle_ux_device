import {
  BingleJsi,
  initBingleJsi,
  BingleJsiConfig,
  KeypairStatus as JsiKeypairStatus,
  ContactSource,
  DeliveryRoute as JsiDeliveryRoute,
  KeyStorageStatus,
  MessagingSettings,
  StateFileStatus,
} from 'react-native-bingle-jsi';

import {
  NativeEventEmitter,
  NativeModules,
  DeviceEventEmitter,
  Platform,
} from 'react-native';

import RNFS from 'react-native-fs';

import {
  getEffectiveMessaging,
  loadUserPrefs,
  sfModeToGates,
} from './messagingSettings';
import { appRecordStore, type AppRecords } from './appRecords';
import { prepareDeviceStorage } from './deviceStorage';
import { loadApplicationBuildConfig } from './applicationBuildConfig';
import { MODERATORS_NAME } from '../branding';
import { getEffectiveIpFamily } from './ipFamily';
import { isUnread, ReadStateStore, sanitizeReadState } from './readState';

// Re-exported so screens can type against the engine's runtime messaging
// settings without importing the native package directly.
export type { MessagingSettings };
export type { KeyStorageStatus, StateFileStatus };

export type KeypairStatus =
  | 'ACTIVE'
  | 'None'
  | 'UNFUNDED'
  | 'FUNDED'
  | 'NO_BLOCKCHAIN'
  | 'UPGRADE_REQUIRED';

/**
 * Stable, typed error for a handle-registration conflict. The jsi/rust side
 * throws a `HandleTaken` error whose message contains "Handle already in use";
 * we normalise it here so callers can match on the type rather than the copy.
 */
export class HandleTakenError extends Error {
  constructor(message = 'Handle already in use') {
    super(message);
    this.name = 'HandleTaken';
  }
}

// Thrown by importKeypair when the supplied passphrase is not a valid 25-word
// Algorand mnemonic, so the UI can show a friendly message rather than a raw
// backend error.
export class InvalidPassphraseError extends Error {
  constructor(
    message = 'That passphrase is not a valid 25-word recovery phrase',
  ) {
    super(message);
    this.name = 'InvalidPassphrase';
  }
}

// Thrown by generateKeypair and importKeypair when the new key would replace a
// different key the user syncs through iCloud Keychain, which removes that
// account from every device on their Apple Account (bingle_rust #452, issue
// bingle_ux_rn#179). Nothing changed; retry with replaceSyncedKey once the user agrees.
export class SyncedKeyWouldBeReplacedError extends Error {
  constructor(readonly storedAddress: string) {
    super('A different synced account key is stored');
    this.name = 'SyncedKeyWouldBeReplaced';
  }
}

// The engine's refusal, as the iOS bridge words it
// (`SyncedKeyWouldBeReplaced(storedAddress: "…")`), or null for any other error.
const syncedKeyRefusal = (error: any): SyncedKeyWouldBeReplacedError | null => {
  const message: unknown = error?.message;
  if (
    typeof message !== 'string' ||
    !message.includes('SyncedKeyWouldBeReplaced')
  ) {
    return null;
  }
  const match = /stored_?[aA]ddress(?:: "|=)([A-Z2-7]+)/.exec(message);
  return new SyncedKeyWouldBeReplacedError(match?.[1] ?? '');
};

export interface Contact {
  id: string;
  name: string;
  handle: string;
  avatarUrl?: string;
  /** The build's report account, shown as the moderators' conversation
   * (#13). */
  moderators?: boolean;
}

/** One result of a handle search (bingle_ux_rn#145). */
export interface HandleMatch {
  id: string;
  /** The handle exactly as registered on the blockchain. */
  canonicalHandle: string;
  /** Whether it is the handle typed, ignoring case and punctuation. */
  exact: boolean;
}

/** How many registered handles a search lists (bingle_ux_rn#145). */
export const HANDLE_SEARCH_LIMIT = 10;

/** How a message travelled: over a live session, or through a Sidewinder
 * Mailbox (store-and-forward). */
export type DeliveryRoute = 'direct' | 'storeAndForward';

export interface Message {
  // The engine's stable message identifier (bingle_rust #209).
  id: string;
  text: string;
  sender: 'me' | string;
  // When the message was sent (ISO): the sender-stamped time when known, else
  // the time this client queued or received it. Messages are ordered and
  // grouped by it (issues bingle_ux_rn#50, bingle_ux_rn#51).
  sentAt: string;
  // When this client received the message (ISO); null for one it sent.
  deliveredAt?: string | null;
  // Base64 Ed25519 sender signature, kept for content reports (issue bingle_ux_rn#33).
  signature?: string | null;
  // The sender-stamped send time (epoch ms) covered by `signature`; null when
  // the sender didn't sign (e.g. a message this client sent).
  signedSentTime?: number | null;
  algoAddress?: string | null;
  cipherSuite?: string | null;
  // null when the route is not known (e.g. a pending send).
  deliveryRoute?: DeliveryRoute | null;
  isPending?: boolean;
  progress?: number;
  failureReason?: string | null;
}

export interface Conversation {
  contact: Contact;
  lastMessage?: Message;
  // Received messages not yet read (issue bingle_ux_rn#180); absent for a search result.
  unreadCount?: number;
}

/** Emitted on DeviceEventEmitter when a conversation is marked read (bingle_ux_rn#180). */
export const READ_STATE_CHANGED_EVENT = 'bingle:readStateChanged';

/** Build/version details for the native Bingle core (from BingleJsi.version()). */
export interface VersionInfo {
  version: string;
  gitSha: string | null;
  buildTimestamp: string;
  buildNumber: string;
}

export interface ExportedKey {
  id: string;
  passphrase: string;
}

/**
 * How the device reaches the network, from getNatType() and the onListening
 * event: `nat_type` is the IPv4 NAT type, `nat_type_v6` the IPv6 reachability,
 * `ip_family_in_use` the families the node can be reached over now, and
 * `ipv4_via_nat64` whether IPv4 goes through NAT64 (react-native-bingle-jsi
 * 0.4.2). An older engine leaves the last three out; the connection indicator
 * reads a missing one as Unknown, None or false (issue #17).
 */
export interface NatStatus {
  nat_type: string;
  nat_type_v6?: string;
  ip_family_in_use?: string;
  ipv4_via_nat64?: boolean;
}

/** The `bingle:onListening` event's payload. An IPv6-only change comes with
 * `listening` unchanged. */
export interface ListeningEvent extends NatStatus {
  listening: boolean;
}

export interface BingleClient {
  getKeypairStatus(): Promise<{
    status: KeypairStatus;
    requiredAlgo?: number;
    address?: string;
    handle?: string;
  }>;
  /** Create an account key on the device. Rejects with
   * SyncedKeyWouldBeReplacedError, changing nothing, when a different key the
   * user syncs through iCloud Keychain is stored, unless replaceSyncedKey
   * (issue bingle_ux_rn#179). */
  generateKeypair(replaceSyncedKey?: boolean): Promise<void>;
  /** Adopt an existing account from its 25-word Algorand passphrase (issue bingle_ux_rn#3).
   * replaceSyncedKey as for generateKeypair. */
  importKeypair(passphrase: string, replaceSyncedKey?: boolean): Promise<void>;
  /** The address and status on this network of the account a 25-word passphrase belongs to,
   * without adopting it (bingle_ux_rn#135). Rejects a malformed phrase as importKeypair does. */
  inspectPassphrase(
    passphrase: string,
  ): Promise<{ status: KeypairStatus; address?: string }>;
  registerKeypair(handle: string): Promise<void>;
  getNatType(): Promise<NatStatus>;
  /** The network ("mainnet" / "testnet") from the loaded node config, or null. */
  getNetwork(): Promise<string | null>;
  /** Build/version details for the native Bingle core (for the About screen). */
  getVersion(): Promise<VersionInfo>;
  /** Build/version details for every native library module, keyed by module name
   * (e.g. "Base" for bingle_core, "JSI" for the binding) (bingle_ux_rn#166). */
  getVersions(): Promise<Record<string, VersionInfo>>;
  getContacts(): Promise<Contact[]>;
  addContact(contact: Omit<Contact, 'id'>): Promise<Contact>;
  // Self-service block (issue bingle_ux_rn#34): the engine drops a blocked user's live and
  // Mailbox messages; the app also hides what was stored before the block.
  blockUser(handle: string, address: string | null): Promise<void>;
  unblockUser(id: string): Promise<void>;
  getBlockedContacts(): Promise<Contact[]>;
  /** Whether the user, or a moderator (bingle_ux_rn#214), has blocked this handle. A
   *  blocked user can't be chosen to start a chat. */
  isBlocked(handle: string): Promise<boolean>;
  getMessages(handle: string): Promise<Message[]>;
  getConversations(): Promise<Conversation[]>;
  /** Mark a conversation read up to now (issue bingle_ux_rn#180). */
  markConversationRead(handle: string): Promise<void>;
  /** Whether the engine can delete the account (react-native-bingle-jsi
   * 0.3.35 and later, issue bingle_ux_rn#45). */
  canDeleteAccount(): boolean;
  /** Delete the account (issue bingle_ux_rn#45): the engine opts it out of the Bingle DApp
   * and clears this device; the client clears its unread state and the icon
   * badge. Rejects with nothing changed when the on-chain
   * step fails, and a retry resumes a part-way failure. The next call
   * initialises the engine afresh, into first run. */
  deleteAccount(): Promise<void>;
  /** The number of unread received messages across every conversation. */
  getUnreadTotal(): Promise<number>;
  sendMessageToHandle(handle: string, text: string): Promise<void>;
  queueMessage(handle: string, text: string): Promise<void>;
  networkAvailable(forceRecheck: boolean): Promise<boolean>;
  /** Whether a read of the Algorand node has succeeded this session (issue
   * bingle_ux_rn#204), so the app is online even while the P2P transport has no route. */
  algorandReachable(): Promise<boolean>;
  handleLookup(handle: string): Promise<{ id: string } | null>;
  handleLookupPartial(
    handle: string,
  ): Promise<{ id: string; canonicalHandle: string } | null>;
  /** Handle search (bingle_ux_rn#145): up to `limit` registered handles starting with
   *  `prefix`, exact match first, then the oldest. Empty when none match. */
  handleLookupMatches(prefix: string, limit?: number): Promise<HandleMatch[]>;
  getExportedKey(): Promise<ExportedKey>;
  /** What the key store reports about the recovery phrase (issue bingle_ux_rn#141): the
   * sync choice, the backup confirmation and a key left by an earlier install.
   * Null where the phrase stays in the state file (Android). */
  keyStorageStatus(): Promise<KeyStorageStatus | null>;
  /** The user's choice between iCloud Keychain sync (true) and this device
   * only (false), recorded so it isn't asked again (issue bingle_ux_rn#141). Turning sync
   * off removes the key from the user's other devices, and the engine refuses
   * it until the phrase is backed up. */
  setKeySync(sync: boolean): Promise<void>;
  /** Record that the user confirmed the recovery phrase is backed up. Does
   * nothing where the phrase stays in the state file. */
  markPhraseBackedUp(): Promise<void>;
  /** Use the key an earlier install left in the Keychain (a reinstall, or a
   * new device with iCloud Keychain sync) without entering the phrase. */
  restoreStoredKey(): Promise<void>;
  /** What the engine's load of the state file found (issue bingle_ux_rn#142). Check it
   * before treating an empty state as a new user: "locked" means load again
   * once the device unlocks, and "recovery_phrase_required" means a state file
   * restored from a backup that opens only with the recovery phrase. */
  stateFileStatus(): Promise<StateFileStatus>;
  /** Load the state file again: after a launch while the device was locked. */
  reloadState(): Promise<void>;
  /** Open a state file restored from a backup with the account's recovery
   * phrase. A phrase that doesn't open it rejects with InvalidPassphraseError
   * and changes nothing. */
  openStateWithRecoveryPhrase(phrase: string): Promise<void>;
  /** Save, then wipe the state file's key from memory, as the device locks.
   * Does nothing before the engine is initialised. */
  forgetStateKey(): Promise<void>;
  /** Delete a restored state file that the user can't open, so the app starts
   * afresh without its messages. The next call initialises the engine again. */
  discardStateFile(): Promise<void>;
  /** One of the app's own records in the state file (bingle_ux_rn#196): its JSON, or null.
   * Sealed with the state file and deleted with the account. */
  appRecord(name: string): Promise<string | null>;
  /** Store an app record; resolves once it is saved. */
  setAppRecord(name: string, json: string): Promise<void>;
  /** Remove an app record and save. */
  removeAppRecord(name: string): Promise<void>;
  /**
   * App-lifecycle notifications for the native engine (bingle_rust PR bingle_ux_rn#51).
   * foregrounding refreshes the relay listener registration so inbound recovers
   * immediately after a background/idle period (issue bingle_ux_rn#50); backgrounding lets
   * the engine pause battery-costly keep-alives while suspended. Call these from
   * the host app's AppState listener.
   */
  foregrounding(): Promise<void>;
  backgrounding(): Promise<void>;
  /**
   * Tells the engine the device's network changed (bingle_ux_rn#211, bingle_rust #526), so
   * it finds its NAT64 prefix, IPv4 route and STUN addresses again at once
   * instead of after its 60 s hold. Best-effort like the lifecycle calls: never
   * throws, and does nothing before the engine is initialised.
   */
  networkChange(): Promise<void>;
  /**
   * Runtime messaging-settings API (bingle_jsi #242). The Settings screen
   * (issue bingle_ux_rn#52) applies notify / store-and-forward toggles to the running
   * session with these — no re-init, so keypair, contacts, history, and active
   * connections are preserved.
   */
  setStoreAndForward(send: boolean, receive: boolean): Promise<void>;
  setNotify(enabled: boolean, gatewayUrl: string | null): Promise<void>;
  /** Switch the moderator blocklist (bingle_rust #531, issue bingle_ux_rn#213). */
  setGlobalBlock(enabled: boolean): Promise<void>;
  /** Current effective messaging settings held by the engine, for the Settings
   * screen to render live state. */
  getMessagingSettings(): Promise<MessagingSettings>;
}

const defaultConfig: Partial<BingleJsiConfig> = {
  handle: null,
  passphrase: null,
  relay: false,
  static_ip: null,
  stun_servers: null,
  // Matches setLogCallback: whichever is installed first sets the level.
  log_level: __DEV__ ? 'debug' : 'warn',
  app_id: null,
  asset_id: null,
  handle_cache_expiry_secs: null,
  // The recovery phrase lives in the iOS Keychain, out of the state file and
  // device backups (issue bingle_ux_rn#141); the engine moves an existing phrase there on
  // first load. Android keeps it in the state file: the engine refuses the
  // Keychain store anywhere but iOS.
  key_storage: Platform.OS === 'ios' ? 'keychain' : 'file',
  // Seal the state file, messages included, under a key in this device's
  // Keychain and the recovery phrase (issue bingle_ux_rn#142); the engine seals an existing
  // plain file on first load. It needs the Keychain store, so iOS only.
  encrypt_state: Platform.OS === 'ios',
  // Deliver queued messages with the engine's shared sender (bingle_rust
  // #283), which wakes as soon as a message is queued and forwards to the
  // Mailbox when the peer was just unreachable. Every send is queued (bingle_ux_rn#43).
  send_pending_messages: true,
  debug: true,
};

let initPromise: Promise<void> | null = null;
// Whether _initialize has added the native event listeners in this runtime.
let nativeListenersRegistered = false;
// The network ("mainnet" / "testnet") read from the loaded node config file at
// init time. Populated by _initialize; surfaced via client.getNetwork().
let selectedNetwork: string | null = null;
const senderIdByHandle = new Map<string, string>();
let messageEventVersion = 0;
let inFlightMessagesSnapshot: Promise<{
  all: NativeStoredMessage[];
  status: {
    id?: string | null;
    handle?: string | null;
  };
  contacts: Array<{
    id: string;
    handle: string;
  }>;
}> | null = null;

type NativeStoredMessage = {
  id: string;
  sender_handle: string;
  recipient_handles: string[];
  // Deprecated by the engine (bingle_rust #209); read only by sentTime and
  // deliveredTime below.
  timestamp: number;
  text: string;
  cipher_suite?: string | null;
  progress?: number;
  failure_reason?: string | null;
  sent_time?: number | null;
  delivered_time?: number | null;
  signature?: string | null;
  delivery_route?: JsiDeliveryRoute | null;
};

// The deprecated native `timestamp` is the time this client stored a message:
// the queue time of one it sent, the arrival time of one it received over a
// live session. The engine reports no other time for those cases, so these two
// helpers fall back to it, as the engine's own send-time ordering does
// (bingle_rust #69).

// Epoch millis a message was sent: the sender-stamped time, else the Mailbox
// fetch time, else the time this client stored it.
function sentTime(message: NativeStoredMessage): number {
  return message.sent_time ?? message.delivered_time ?? message.timestamp;
}

// Epoch millis this client received a message.
function receivedTime(message: NativeStoredMessage): number {
  return message.delivered_time ?? message.timestamp;
}

// Epoch millis this client received a message, or null for one it sent.
function deliveredTime(
  message: NativeStoredMessage,
  isSentMessage: boolean,
): number | null {
  if (isSentMessage) {
    return null;
  }
  return receivedTime(message);
}

function toIso(millis: number | null): string | null {
  return millis === null ? null : new Date(millis).toISOString();
}

// Payloads of the events the BingleJsi native module emits, so the typed
// NativeEventEmitter can check each listener.
type BingleJsiEvents = {
  onLog: [NativeLogEvent];
  onMessage: [any];
  onListening: [ListeningEvent];
  onMailboxChecked: [{ read: number }];
  onMailboxProgress: [MailboxProgressEvent];
};

/**
 * A stage of a Mailbox check, as the engine reports it (bingle_rust #447):
 * `read` counts the messages read so far in this check, and `retry_in_secs`
 * comes only with `unreachable`.
 */
export type MailboxProgressEvent = {
  stage: 'connecting' | 'reading' | 'unreachable';
  read: number;
  retry_in_secs?: number | null;
};

type NativeLogEvent = {
  timestamp?: number | string | null;
  level?: string | null;
  message?: unknown;
};

function extractCipherSuiteFromText(text: string): string | null {
  const trimmedText = text.trim();
  if (!trimmedText.startsWith('{') || !trimmedText.endsWith('}')) {
    return null;
  }

  try {
    const payload = JSON.parse(trimmedText) as {
      cipher_suite?: unknown;
      cipherSuite?: unknown;
    };
    const cipherSuite = payload.cipher_suite ?? payload.cipherSuite;
    return typeof cipherSuite === 'string' && cipherSuite.trim().length > 0
      ? cipherSuite
      : null;
  } catch {
    return null;
  }
}

function resolveCipherSuite(message: NativeStoredMessage): string | null {
  if (
    typeof message.cipher_suite === 'string' &&
    message.cipher_suite.trim().length > 0
  ) {
    return message.cipher_suite;
  }

  return extractCipherSuiteFromText(message.text);
}

// The engine reports the route (bingle_rust #291) once a send completes or a
// message is received. Messages stored before it did have none: a received one
// is still recognisable as store-and-forward by the delivered time the engine
// stamps when it reads a Mailbox, but an old sent one carries nothing that tells
// the two routes apart, so its route stays unknown.
function resolveDeliveryRoute(
  message: NativeStoredMessage,
  isSentMessage: boolean,
): DeliveryRoute | null {
  if (message.delivery_route === 'StoreAndForward') {
    return 'storeAndForward';
  }
  if (message.delivery_route === 'Direct') {
    return 'direct';
  }
  if (isSentMessage) {
    return null;
  }
  return message.delivered_time != null ? 'storeAndForward' : 'direct';
}

async function getMessagesSnapshot() {
  if (!inFlightMessagesSnapshot) {
    inFlightMessagesSnapshot = (async () => {
      await ensureInitialized();

      let snapshotVersion = messageEventVersion;
      while (true) {
        const [all, status, contacts, blockedKeys] = await Promise.all([
          BingleJsi.getMessages(),
          BingleJsi.keypairStatus(),
          BingleJsi.getContacts(),
          blockedHandleKeys(),
        ]);

        if (snapshotVersion === messageEventVersion) {
          // Messages stored before a block stay on disk; hide them, whether
          // the user blocked the sender (issue bingle_ux_rn#34) or a moderator did (bingle_ux_rn#214).
          const fromBlocked = (m: NativeStoredMessage) =>
            blockedKeys.has(engineHandleKey(m.sender_handle)) ||
            m.recipient_handles.some(h => blockedKeys.has(engineHandleKey(h)));
          // The conversation list also makes a row for every contact. The
          // engine moves a self-blocked contact out of getContacts(), but a
          // moderator-blocked one stays there, so drop it here as well.
          return {
            all: (all as NativeStoredMessage[]).filter(m => !fromBlocked(m)),
            status,
            contacts: contacts.filter(
              c => !blockedKeys.has(engineHandleKey(c.handle)),
            ),
          };
        }

        snapshotVersion = messageEventVersion;
      }
    })().finally(() => {
      inFlightMessagesSnapshot = null;
    });
  }

  return inFlightMessagesSnapshot;
}

function normalizeLogTimestamp(
  timestamp: number | string | null | undefined,
): string {
  if (typeof timestamp !== 'number' && typeof timestamp !== 'string') {
    return 'unknown-time';
  }

  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return 'unknown-time';
  }

  return parsed.toISOString();
}

function normalizeLogLevel(level: string | null | undefined): string {
  if (typeof level !== 'string' || level.trim().length === 0) {
    return 'INFO';
  }

  return level.toUpperCase();
}

function normalizeLogMessage(message: unknown): string {
  if (typeof message === 'string') {
    return message;
  }

  if (message == null) {
    return '';
  }

  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}

function normalizeHandleForKey(handle: string | null | undefined): string {
  if (typeof handle !== 'string') {
    return '';
  }

  return handle.trim().toLowerCase();
}

// The engine's handle comparison key (bingle_core `normalize_handle`).
export function engineHandleKey(handle: string | null | undefined): string {
  return typeof handle === 'string'
    ? handle.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    : '';
}

// The engine handle key of the build's report account, or '' when the build
// has none.
async function reportHandleKey(): Promise<string> {
  const { reportHandle } = await loadApplicationBuildConfig();
  return engineHandleKey(reportHandle);
}

// Whether a message handle belongs to the conversation with `handle`. The
// report account's conversation matches by engine key (#13), so a report sent
// to "@@admin_report" and a reply from "adminreport" are one conversation;
// any other conversation matches `normalize` as before.
function conversationHandleMatcher(
  handle: string,
  reportKey: string,
  normalize: (h: string | null | undefined) => string,
): (h: string | null | undefined) => boolean {
  if (reportKey !== '' && engineHandleKey(handle) === reportKey) {
    return h => engineHandleKey(h) === reportKey;
  }
  const key = normalize(handle);
  return h => normalize(h) === key;
}

// Engine handle keys of users the app hides: the user's own blocks (issue
// bingle_ux_rn#34) and contacts a moderator has blocked on-chain (bingle_ux_rn#214, bingle_rust #533;
// none when the global blocklist is off). A blocked user is hidden from the
// conversation list and search, and can't be messaged.
async function blockedHandleKeys(): Promise<Set<string>> {
  const [blocked, moderatorBlocked] = await Promise.all([
    BingleJsi.getBlockedContacts(),
    BingleJsi.getModeratorBlockedContacts(),
  ]);
  return new Set(
    [...blocked, ...moderatorBlocked].map(c => engineHandleKey(c.handle)),
  );
}

function toVersionInfo(resp: {
  version: string;
  git_sha: string | null;
  build_timestamp: string;
  build_number: string;
}): VersionInfo {
  return {
    version: resp.version,
    gitSha: resp.git_sha ?? null,
    buildTimestamp: resp.build_timestamp,
    buildNumber: resp.build_number,
  };
}

async function ensureInitialized() {
  if (!initPromise) {
    initPromise = _initialize();
  }
  return initPromise;
}

// Exported so the messaging-settings module (src/api/messagingSettings.ts) can
// persist per-network prefs alongside the identity state file.
export function getStateDir() {
  return Platform.OS === 'ios'
    ? `${RNFS.LibraryDirectoryPath}/Application Support`
    : RNFS.DocumentDirectoryPath;
}

// The suffix of a per-network file name. A null/blank network falls back to an
// explicit "unknown" bucket rather than colliding with a real network's file.
// Exported so onboarding progress (src/onboarding/progressFile.ts) is kept per
// network the same way (issue bingle_ux_rn#134).
export function networkFileSuffix(network: string | null): string {
  return network && network.trim().length > 0 ? network.trim() : 'unknown';
}

// State is kept per network so switching the bundled network (mainnet/testnet)
// doesn't load the other network's identity — which would show a 0 balance and
// push the user back through funding/registration (issue bingle_ux_rn#4). Defaults to
// `selectedNetwork`, which _initialize sets from the node config before any
// state file is touched.
function getLocalStateFilePath(network: string | null = selectedNetwork) {
  return `${getStateDir()}/bingle_state_${networkFileSuffix(network)}.json`;
}

// Pre-per-network builds used a single shared file; retained so existing users
// can be migrated onto the per-network file once (see _initialize).
function getLegacyStateFilePath() {
  return `${getStateDir()}/bingle_state.json`;
}

// The STUN servers come from the default list built into the native core
// (bingle_rust #496 and #695: Cloudflare, Google and Nextcloud by hostname, resolved in both
// address families, so they work on an IPv6-only NAT64 network). A release
// build passes no `stun_servers_file` (issue bingle_ux_rn#204). The bundled stunservers.txt
// remains only as a developer override, for example a LocalNet STUN server: a
// development build passes it when it lists at least one server, and the core
// falls back to its default list when it doesn't. The file stays in the iOS
// bundle and the Android assets until a native change removes those entries.
async function developerStunServersFile(): Promise<string | null> {
  if (!__DEV__) {
    return null;
  }
  const path =
    Platform.OS === 'ios'
      ? `${RNFS.MainBundlePath}/stunservers.txt`
      : `${RNFS.DocumentDirectoryPath}/stunservers.txt`;
  try {
    if (Platform.OS !== 'ios') {
      // Copied every start, so an edited override replaces an earlier copy.
      await RNFS.copyFileAssets('stunservers.txt', path);
    }
    const text = await RNFS.readFile(path, 'utf8');
    return listsStunServer(text) ? path : null;
  } catch {
    return null;
  }
}

// Whether a stunservers.txt lists a server: a line that is neither blank nor a
// `#` comment.
export function listsStunServer(text: string): boolean {
  return text.split(/\r?\n/).some(line => {
    const trimmed = line.trim();
    return trimmed.length > 0 && !trimmed.startsWith('#');
  });
}

async function _initialize() {
  let nodeFile: string;

  // Canonical, network-agnostic node config filename. The deploy scripts
  // (run_ios.sh / run_android.sh --network) copy the selected mainnet or
  // testnet source onto this name before building, so the app always loads
  // whichever network was chosen at deploy time. The `network` field inside
  // the file is the source of truth for the UI indicator (see getNetwork) and
  // now also selects the per-network state file below.
  if (Platform.OS === 'ios') {
    nodeFile = `${RNFS.MainBundlePath}/nodely_node.json`;
  } else {
    nodeFile = `${RNFS.DocumentDirectoryPath}/nodely_node.json`;

    // Copy from assets to DocumentDirectoryPath on Android. The node file is
    // copied unconditionally so a re-deploy that switches network is picked up
    // rather than leaving a stale copy in place.
    try {
      await RNFS.copyFileAssets('nodely_node.json', nodeFile);
    } catch (e) {
      console.error('Failed to prepare config files on Android:', e);
    }
  }

  // Read the selected network from the node config so the UI can display it and
  // so we can pick the matching state file. Must happen before touching state.
  try {
    const nodeJson = await RNFS.readFile(nodeFile, 'utf8');
    const parsed = JSON.parse(nodeJson) as { network?: unknown };
    selectedNetwork =
      typeof parsed.network === 'string' && parsed.network.trim().length > 0
        ? parsed.network
        : null;
  } catch (e) {
    console.warn('Failed to read network from node config:', e);
    selectedNetwork = null;
  }

  // Per-network state file (issue bingle_ux_rn#4). Derived only after selectedNetwork is
  // known so mainnet and testnet keep independent identities.
  const localStateFile = getLocalStateFilePath(selectedNetwork);
  const statePath = localStateFile.substring(
    0,
    localStateFile.lastIndexOf('/'),
  );

  // Ensure state directory exists
  if (!(await RNFS.exists(statePath))) {
    await RNFS.mkdir(statePath);
  }

  // Protection class, the device backup choice and device_only/ (bingle_ux_rn#37, bingle_ux_rn#143).
  // Before the state file is seeded below, so a new install is told apart from
  // an existing one.
  await prepareDeviceStorage();

  if (!(await RNFS.exists(localStateFile))) {
    // One-time migration: adopt a legacy single-file state so users upgrading
    // from the pre-per-network layout keep their identity. The keypair is
    // chain-agnostic, so copying it into whichever network is built first is
    // safe; each network migrates at most once (guarded by the exists check).
    const legacyStateFile = getLegacyStateFilePath();
    if (
      legacyStateFile !== localStateFile &&
      (await RNFS.exists(legacyStateFile))
    ) {
      try {
        await RNFS.copyFile(legacyStateFile, localStateFile);
        console.info(
          `Migrated legacy state into per-network file: ${localStateFile}`,
        );
      } catch (e) {
        console.warn('Failed to migrate legacy state file:', e);
      }
    }

    // Seed an empty state only if we still have no file (no legacy, or the
    // migration failed). In the migration case the file now exists, so this is
    // skipped and the migrated contents are preserved.
    if (!(await RNFS.exists(localStateFile))) {
      await RNFS.writeFile(localStateFile, '{}', 'utf8');
    }
  }

  // Effective notify + store-and-forward settings: the build-time policy from
  // the bundled application build config (application_build_config.json)
  // applied over the user's persisted per-network choice (issue bingle_ux_rn#52). Supplies
  // bingle_local's give-up nudge (bingle_ux_rn#11/#17, same source /register reads) and the
  // store-and-forward gates (epic bingle_ux_rn#200; the Mailbox node is found on-chain from
  // the app id, bingle_rust #246). Live changes go
  // through the runtime API (setNotify / setStoreAndForward) below.
  // The user's own choices are an app record in the state file, which the
  // engine loads in initBingleJsi below, so it starts from the policy's
  // defaults and applySavedMessaging applies them before anything runs (bingle_ux_rn#196).
  const messaging = await getEffectiveMessaging(selectedNetwork, {});
  const sfGates = sfModeToGates(messaging.storeAndForward.mode);
  // The IP families the engine binds at start (bingle_ux_rn#208): the build's value, or
  // the user's saved choice where the build shows the control. After
  // prepareDeviceStorage, since the choice is kept in device_only/.
  const ipFamily = await getEffectiveIpFamily(selectedNetwork);
  const { ipv6TriangleTest, bestIpFamily } = await loadApplicationBuildConfig();

  const config: BingleJsiConfig = {
    ...defaultConfig,
    stun_servers_file: await developerStunServersFile(),
    node_file: nodeFile,
    local: localStateFile,
    notify_gateway_url: messaging.notifyGatewayUrl,
    notify_on_giveup: messaging.notify.value,
    store_and_forward_send: sfGates.send,
    store_and_forward_receive: sfGates.receive,
    store_and_forward_poll_interval_secs:
      messaging.storeAndForwardPollIntervalSecs,
    // The moderator blocklist (bingle_rust #95): the engine drops messages from
    // a sender whose on-chain blocked_user bit is set. Always a boolean, so the
    // engine builds the blocklist and setGlobalBlock can switch it (bingle_ux_rn#213).
    enable_global_block: messaging.globalBlock.value,
    ip_family: ipFamily.value,
    // The IPv6 triangle test (bingle_ux_rn#245, bingle_rust #587): null leaves the engine's
    // default (on); an environment file's true or false overrides it.
    ipv6_triangle_test: ipv6TriangleTest,
    // Registering over the IP family with the best connectivity (#31, bingle_rust #601):
    // null leaves the engine's default (off in 0.4.2); an environment file's true or
    // false overrides it.
    best_ip_family: bestIpFamily,
  } as BingleJsiConfig;

  // Forward backend log messages to the JS console via native events. Once per
  // JavaScript runtime: deleting the account initialises again (bingle_ux_rn#45), and a
  // second set of listeners would deliver every event twice.
  if (NativeModules.BingleJsi && !nativeListenersRegistered) {
    nativeListenersRegistered = true;
    const emitter = new NativeEventEmitter<BingleJsiEvents>(
      NativeModules.BingleJsi,
    );
    emitter.addListener('onLog', (event: NativeLogEvent) => {
      const level = normalizeLogLevel(event?.level);
      const timestamp = normalizeLogTimestamp(event?.timestamp);
      const message = normalizeLogMessage(event?.message);
      const line = `[Bingle/${level}] ${timestamp} ${message}`;

      const payload = {
        level,
        timestamp,
        message,
        line,
      };

      const listenerCount =
        typeof (DeviceEventEmitter as any).listenerCount === 'function'
          ? (DeviceEventEmitter as any).listenerCount('bingle:onLog')
          : 0;

      DeviceEventEmitter.emit('bingle:onLog', payload);

      if (listenerCount < 1) {
        switch (level) {
          case 'ERROR':
            console.error(line);
            break;
          case 'WARN':
            console.warn(line);
            break;
          case 'DEBUG':
          case 'TRACE':
            console.debug(line);
            break;
          default:
            console.log(line);
            break;
        }
      }
    });

    emitter.addListener('onMessage', (event: any) => {
      messageEventVersion += 1;

      const senderHandle =
        typeof event?.sender_handle === 'string' ? event.sender_handle : null;
      const senderId =
        typeof event?.sender_id === 'string' ? event.sender_id : null;

      if (senderHandle && senderId) {
        senderIdByHandle.set(senderHandle, senderId);
      }

      // Never log the event: it holds the message text and the sender.
      console.log('[Bingle/Message] received');
      DeviceEventEmitter.emit('bingle:onMessage', event);
    });

    emitter.addListener('onListening', (event: ListeningEvent) => {
      console.log('[Bingle/Listening]', event);
      DeviceEventEmitter.emit('bingle:onListening', event);
    });

    // A Mailbox check that reached the node finished, with the number of
    // messages it read (0 included), so the nudge banner can clear (issue bingle_ux_rn#100).
    emitter.addListener('onMailboxChecked', (event: { read: number }) => {
      console.log('[Bingle/MailboxChecked]', event);
      DeviceEventEmitter.emit('bingle:onMailboxChecked', event);
    });

    // A Mailbox check moved on a stage, so the nudge banner can show it
    // (issue bingle_ux_rn#174).
    emitter.addListener('onMailboxProgress', (event: MailboxProgressEvent) => {
      console.log('[Bingle/MailboxProgress]', event);
      DeviceEventEmitter.emit('bingle:onMailboxProgress', event);
    });

    // Android might not have setLogCallback implemented yet
    if (typeof BingleJsi.setLogCallback === 'function') {
      // The engine's INFO lines include message text, so a release build, whose
      // console goes to the system log, asks for warnings and errors only.
      await BingleJsi.setLogCallback(__DEV__ ? 'INFO' : 'WARN');
      console.log(' Log callback registered.');
    }
  } else if (!NativeModules.BingleJsi) {
    console.warn('BingleJsi native module not found; event listeners skipped.');
  }

  console.log('Calling initBingleJsi');
  await initBingleJsi(config);
  console.log('Initialization complete, initBingleJsi done.');

  if (typeof BingleJsi.setListeningCallback === 'function') {
    await BingleJsi.setListeningCallback();
    console.log('Listening callback registered.');
  }

  if (typeof BingleJsi.setMessageCallback === 'function') {
    await BingleJsi.setMessageCallback();
    console.log('Message callback registered.');
  }

  if (typeof BingleJsi.setMailboxCheckCallback === 'function') {
    await BingleJsi.setMailboxCheckCallback();
    console.log('Mailbox check callback registered.');
  }

  await applySavedMessaging();
}

// The engine's app records (bingle_ux_rn#196), for use once it is initialised: start-up
// reads them directly, since the client's own methods wait for start-up. The
// iOS bridge resolves a missing record as undefined rather than null.
const engineRecords: AppRecords = {
  appRecord: async name => (await BingleJsi.appRecord(name)) ?? null,
  setAppRecord: (name, json) => BingleJsi.setAppRecord(name, json),
  removeAppRecord: name => BingleJsi.removeAppRecord(name),
};

// The app records after start-up, for the client and its stores.
const readyRecords: AppRecords = {
  appRecord: async name => {
    await ensureInitialized();
    return engineRecords.appRecord(name);
  },
  setAppRecord: async (name, json) => {
    await ensureInitialized();
    await engineRecords.setAppRecord(name, json);
  },
  removeAppRecord: async name => {
    await ensureInitialized();
    await engineRecords.removeAppRecord(name);
  },
};

// Apply the user's saved notify, store-and-forward and moderator blocklist
// choices to the engine, over the policy defaults it started with (bingle_ux_rn#196). Run when the state file
// opens: at start-up, before anything is sent or polled, and again when a
// locked or restored file opens later. A failure leaves the defaults.
async function applySavedMessaging(): Promise<void> {
  try {
    const saved = await getEffectiveMessaging(
      selectedNetwork,
      await loadUserPrefs(selectedNetwork, engineRecords),
    );
    const gates = sfModeToGates(saved.storeAndForward.mode);
    await BingleJsi.setStoreAndForward(gates.send, gates.receive);
    await BingleJsi.setNotify(saved.notify.value, saved.notifyGatewayUrl);
    // Init built the blocklist at the policy's default (bingle_ux_rn#213). Switch it only
    // when the user may change it and it differs from the engine's state: the
    // default at start-up, or an earlier choice when a file opens later.
    if (saved.globalBlock.editable) {
      const live = await BingleJsi.messagingSettings();
      if (
        live.global_block !== null &&
        live.global_block !== saved.globalBlock.value
      ) {
        await BingleJsi.setGlobalBlock(saved.globalBlock.value);
      }
    }
  } catch (error) {
    console.warn('Could not apply the saved messaging settings:', error);
  }
}

const INVALID_MNEMONIC_MESSAGE =
  'That recovery phrase is not valid — check the words and their order.';

// Whitespace and case normalised (mnemonics are lowercase, space-separated
// words). Word-count feedback comes first, so a dropped or extra word gives an
// actionable message rather than a generic "invalid phrase". The passphrase is
// never logged; the count is safe to surface.
const normalizePassphrase = (passphrase: string): string => {
  const normalized = passphrase.trim().replace(/\s+/g, ' ').toLowerCase();
  const wordCount = normalized.length === 0 ? 0 : normalized.split(' ').length;
  if (wordCount !== 25) {
    throw new InvalidPassphraseError(
      `A recovery phrase has 25 words — you entered ${wordCount}.`,
    );
  }
  return normalized;
};

const mapStatus = (s: JsiKeypairStatus): KeypairStatus => {
  if ((s as any) === 'NoBlockchain') {
    return 'NO_BLOCKCHAIN';
  }
  // The native lib (bingle_rust PR#11) reports an app that is too old to
  // understand the current keypair as "UpgradeRequired". The bundled JSI enum
  // may predate this variant, so match on the raw string as well.
  if ((s as any) === 'UpgradeRequired') {
    return 'UPGRADE_REQUIRED';
  }

  const enumValues = (JsiKeypairStatus as any) ?? {};
  const activeStatus = enumValues.Active ?? 'ACTIVE';
  const noneStatus = enumValues.None ?? 'None';
  const unfundedStatus = enumValues.Unfunded ?? 'UNFUNDED';
  const fundedStatus = enumValues.Funded ?? 'FUNDED';
  const upgradeRequiredStatus = enumValues.UpgradeRequired ?? 'UpgradeRequired';

  switch (s) {
    case activeStatus:
      return 'ACTIVE';
    case noneStatus:
      return 'None';
    case unfundedStatus:
      return 'UNFUNDED';
    case fundedStatus:
      return 'FUNDED';
    case upgradeRequiredStatus:
      return 'UPGRADE_REQUIRED';
    default:
      return 'None';
  }
};

// The file the unread state was kept in before it became an app record (bingle_ux_rn#196),
// per network like the identity state (issue bingle_ux_rn#180).
async function getReadStateFilePath() {
  await ensureInitialized();
  return `${getStateDir()}/read_state_${networkFileSuffix(selectedNetwork)}.json`;
}

// `deleteAccount` is new in react-native-bingle-jsi 0.3.35 (bingle_rust #100):
// an older build doesn't have it, so the app detects it.
function deleteAccountMethod(): (() => Promise<void>) | undefined {
  return (BingleJsi as unknown as { deleteAccount?: () => Promise<void> })
    .deleteAccount;
}

class JsiBingleClient implements BingleClient {
  private readonly readState = new ReadStateStore(
    appRecordStore(
      'read_state',
      getReadStateFilePath,
      sanitizeReadState,
      readyRecords,
    ),
  );

  async getKeypairStatus() {
    await ensureInitialized();
    try {
      const resp = await BingleJsi.keypairStatus();
      const status = mapStatus(resp.status as JsiKeypairStatus);

      if (status === 'UPGRADE_REQUIRED') {
        DeviceEventEmitter.emit('bingle:upgradeRequired');
      }

      return {
        status,
        requiredAlgo: resp.required_algo ?? undefined,
        address: resp.id ?? undefined,
        handle: resp.handle ?? undefined,
      };
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        return { status: 'NO_BLOCKCHAIN' as KeypairStatus };
      }
      throw error;
    }
  }

  async generateKeypair(replaceSyncedKey = false) {
    await ensureInitialized();
    try {
      await (replaceSyncedKey
        ? BingleJsi.generateKeypairReplacing(true)
        : BingleJsi.generateKeypair());
    } catch (error: any) {
      const refusal = syncedKeyRefusal(error);
      if (refusal !== null) {
        throw refusal;
      }
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      throw error;
    }
  }

  // Import an existing account from its 25-word passphrase and make it the
  // current keypair (issue bingle_ux_rn#3). Whitespace is normalised (mnemonics are
  // lowercase, space-separated words); the passphrase is never logged. Only the
  // core's own "invalid passphrase" rejection surfaces as InvalidPassphraseError;
  // any other failure, such as a key that can't be stored, is passed on, so a
  // correct phrase is never reported as wrong (issue #86).
  async importKeypair(passphrase: string, replaceSyncedKey = false) {
    await ensureInitialized();
    const normalized = normalizePassphrase(passphrase);
    try {
      await (replaceSyncedKey
        ? BingleJsi.importKeypairReplacing(normalized, true)
        : BingleJsi.importKeypair(normalized));
    } catch (error: any) {
      const refusal = syncedKeyRefusal(error);
      if (refusal !== null) {
        throw refusal;
      }
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      if (error?.message?.includes('invalid passphrase')) {
        // 25 words that aren't a valid Algorand mnemonic (an unknown word or
        // a wrong checksum).
        throw new InvalidPassphraseError(INVALID_MNEMONIC_MESSAGE);
      }
      throw error;
    }
  }

  // Unlike importKeypair this reads the chain, so only the core's own
  // "invalid passphrase" rejection means a bad phrase; any other failure is
  // passed on for the caller's connection message.
  async inspectPassphrase(passphrase: string) {
    await ensureInitialized();
    const normalized = normalizePassphrase(passphrase);
    try {
      const resp = await BingleJsi.inspectPassphrase(normalized);
      return {
        status: mapStatus(resp.status as JsiKeypairStatus),
        address: resp.id ?? undefined,
      };
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      if (error?.message?.includes('invalid passphrase')) {
        throw new InvalidPassphraseError(INVALID_MNEMONIC_MESSAGE);
      }
      throw error;
    }
  }

  async registerKeypair(handle: string) {
    await ensureInitialized();
    try {
      await BingleJsi.registerKeypair(handle);
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      if (
        error?.name === 'HandleTaken' ||
        error?.message?.includes('HandleTaken') ||
        error?.message?.includes('Handle already in use')
      ) {
        throw new HandleTakenError();
      }
      throw error;
    }
  }

  // The phrase comes from the engine's memory (bingle_rust #466): with the
  // Keychain store the state file doesn't hold it.
  async getExportedKey() {
    await ensureInitialized();
    const { id, passphrase } = await BingleJsi.exportKeypair();
    if (!id || !passphrase.trim()) {
      throw new Error('No keypair available for export');
    }
    return { id, passphrase };
  }

  async keyStorageStatus() {
    await ensureInitialized();
    const status = await BingleJsi.keyStorageStatus();
    return status.backend === 'keychain' ? status : null;
  }

  async setKeySync(sync: boolean) {
    await ensureInitialized();
    await BingleJsi.setDeviceOnly(!sync);
  }

  async markPhraseBackedUp() {
    if ((await this.keyStorageStatus()) !== null) {
      await BingleJsi.markPhraseBackedUp();
    }
  }

  async restoreStoredKey() {
    await ensureInitialized();
    await BingleJsi.restoreStoredKey();
  }

  async stateFileStatus() {
    await ensureInitialized();
    return BingleJsi.stateFileStatus();
  }

  async reloadState() {
    await ensureInitialized();
    await BingleJsi.load(getLocalStateFilePath());
    await applySavedMessaging();
  }

  async openStateWithRecoveryPhrase(phrase: string) {
    await ensureInitialized();
    const normalized = normalizePassphrase(phrase);
    try {
      await BingleJsi.openStateWithRecoveryPhrase(normalized);
      await applySavedMessaging();
    } catch (error: any) {
      if (error?.message?.includes('RecoveryPhraseRequired')) {
        throw new InvalidPassphraseError(
          "That recovery phrase doesn't open these messages. Check the words and their order.",
        );
      }
      if (error?.message?.includes('invalid passphrase')) {
        throw new InvalidPassphraseError(INVALID_MNEMONIC_MESSAGE);
      }
      throw error;
    }
  }

  async forgetStateKey() {
    if (initPromise === null) {
      return;
    }
    await initPromise;
    await BingleJsi.forgetStateKey();
  }

  appRecord(name: string) {
    return readyRecords.appRecord(name);
  }

  setAppRecord(name: string, json: string) {
    return readyRecords.setAppRecord(name, json);
  }

  removeAppRecord(name: string) {
    return readyRecords.removeAppRecord(name);
  }

  async discardStateFile() {
    await ensureInitialized();
    const localStateFile = getLocalStateFilePath();
    if (await RNFS.exists(localStateFile)) {
      await RNFS.unlink(localStateFile);
    }
    // Initialise afresh on the next call, which seeds an empty state.
    initPromise = null;
  }

  async getNatType(): Promise<NatStatus> {
    await ensureInitialized();
    const resp = await BingleJsi.getNatType();
    return {
      nat_type: resp.nat_type,
      nat_type_v6: resp.nat_type_v6,
      ip_family_in_use: resp.ip_family_in_use,
      ipv4_via_nat64: resp.ipv4_via_nat64,
    };
  }

  async getNetwork() {
    await ensureInitialized();
    return selectedNetwork;
  }

  async getVersion(): Promise<VersionInfo> {
    await ensureInitialized();
    return toVersionInfo(await BingleJsi.version());
  }

  async getVersions(): Promise<Record<string, VersionInfo>> {
    await ensureInitialized();
    const resp = await BingleJsi.getVersions();
    return Object.fromEntries(
      Object.entries(resp).map(([module, info]) => [
        module,
        toVersionInfo(info),
      ]),
    );
  }

  async getContacts() {
    await ensureInitialized();
    // The engine already leaves out the user's own blocks; drop a moderator's
    // blocks too, so New Message doesn't suggest them.
    const [contacts, blockedKeys] = await Promise.all([
      BingleJsi.getContacts(),
      blockedHandleKeys(),
    ]);
    return contacts
      .filter(c => !blockedKeys.has(engineHandleKey(c.handle)))
      .map(c => ({
        id: c.id,
        name: c.handle, // JsiContact doesn't have a 'name' field, using handle
        handle: c.handle,
      }));
  }

  async isBlocked(handle: string) {
    await ensureInitialized();
    return (await blockedHandleKeys()).has(engineHandleKey(handle));
  }

  async addContact(contact: Omit<Contact, 'id'>) {
    await ensureInitialized();
    const remote = await this.handleLookup(contact.handle);
    if (!remote) {
      throw new Error(`Could not find handle: ${contact.handle}`);
    }
    await BingleJsi.addContact(contact.handle, remote.id, ContactSource.Manual);
    return { ...contact, id: remote.id };
  }

  async blockUser(handle: string, address: string | null) {
    await ensureInitialized();
    const id = address ?? (await this.handleLookup(handle))?.id;
    if (!id) {
      throw new Error(`Could not find handle: ${handle}`);
    }
    // The engine can only block a contact, so record the sender first.
    const known = await BingleJsi.getContacts();
    if (!known.some(c => c.id === id)) {
      await BingleJsi.addContact(handle, id, ContactSource.Received);
    }
    await BingleJsi.blockContact(id);
    // Invalidate any in-flight message snapshot taken before the block.
    messageEventVersion += 1;
  }

  async unblockUser(id: string) {
    await ensureInitialized();
    await BingleJsi.unblockContact(id);
    messageEventVersion += 1;
  }

  async getBlockedContacts() {
    await ensureInitialized();
    const contacts = await BingleJsi.getBlockedContacts();
    return contacts.map(c => ({ id: c.id, name: c.handle, handle: c.handle }));
  }

  async getMessages(handle: string) {
    const { all, status, contacts } = await getMessagesSnapshot();
    const myHandle = status.handle;
    const contactIdByHandle = new Map(contacts.map(c => [c.handle, c.id]));
    const matches = conversationHandleMatcher(
      handle,
      await reportHandleKey(),
      h => h ?? '',
    );

    return (all as NativeStoredMessage[])
      .filter(
        m => matches(m.sender_handle) || m.recipient_handles.some(matches),
      )
      .sort((a, b) => sentTime(a) - sentTime(b))
      .map(m => {
        const isSentMessage = m.sender_handle === myHandle;
        const peerHandle = isSentMessage
          ? (m.recipient_handles.find(
              recipientHandle => recipientHandle !== myHandle,
            ) ?? handle)
          : m.sender_handle;
        const peerId =
          senderIdByHandle.get(peerHandle) ??
          contactIdByHandle.get(peerHandle) ??
          null;

        const progress = m.progress ?? 1.0;
        // console.log(`getMessages: ${JSON.stringify(m)}`);
        return {
          id: m.id,
          text: m.text,
          sender: isSentMessage ? 'me' : m.sender_handle,
          sentAt: new Date(sentTime(m)).toISOString(),
          deliveredAt: toIso(deliveredTime(m, isSentMessage)),
          signature: m.signature ?? null,
          signedSentTime: m.sent_time ?? null,
          algoAddress: peerId,
          cipherSuite: resolveCipherSuite(m),
          deliveryRoute: resolveDeliveryRoute(m, isSentMessage),
          isPending: isSentMessage && progress < 1.0,
          progress,
          failureReason: m.failure_reason ?? null,
        };
      });
  }

  async getConversations() {
    const [{ all: allMessages, status, contacts }, readState] =
      await Promise.all([getMessagesSnapshot(), this.readState.get()]);
    const normalizedMyHandle = normalizeHandleForKey(status.handle);
    const normalizedContacts = contacts.map(c => ({
      id: c.id,
      name: c.handle,
      handle: c.handle,
    }));

    const contactByNormalizedHandle = new Map<string, Contact>();
    normalizedContacts.forEach(c => {
      const normalizedHandle = normalizeHandleForKey(c.handle);
      if (
        normalizedHandle &&
        !contactByNormalizedHandle.has(normalizedHandle)
      ) {
        contactByNormalizedHandle.set(normalizedHandle, c);
      }
    });

    // Get all unique normalized handles from messages (excluding me)
    const allNormalizedHandles = new Set<string>();
    const firstSeenHandleByNormalized = new Map<string, string>();

    allMessages.forEach(m => {
      const normalizedSenderHandle = normalizeHandleForKey(m.sender_handle);
      if (
        normalizedSenderHandle &&
        normalizedSenderHandle !== normalizedMyHandle
      ) {
        allNormalizedHandles.add(normalizedSenderHandle);
        if (!firstSeenHandleByNormalized.has(normalizedSenderHandle)) {
          firstSeenHandleByNormalized.set(
            normalizedSenderHandle,
            m.sender_handle,
          );
        }
      }

      if (m.recipient_handles) {
        m.recipient_handles.forEach(h => {
          const normalizedRecipientHandle = normalizeHandleForKey(h);
          if (
            normalizedRecipientHandle &&
            normalizedRecipientHandle !== normalizedMyHandle
          ) {
            allNormalizedHandles.add(normalizedRecipientHandle);
            if (!firstSeenHandleByNormalized.has(normalizedRecipientHandle)) {
              firstSeenHandleByNormalized.set(normalizedRecipientHandle, h);
            }
          }
        });
      }
    });

    contactByNormalizedHandle.forEach((_contact, normalizedHandle) => {
      allNormalizedHandles.add(normalizedHandle);
    });

    // Content reports (issue bingle_ux_rn#33) are sent as messages to the
    // report handle. Keep that exchange out of the conversation list until the
    // report account sends something: then it is the moderators' conversation
    // (#13). Matched the way the engine resolves handles (alphanumerics only,
    // lowercased), so "@@admin_report" also matches "adminreport".
    const reportKey = await reportHandleKey();
    // The handle the report account last wrote from: the conversation's handle.
    const moderatorsHandle =
      reportKey === ''
        ? undefined
        : [...allMessages]
            .filter(m => engineHandleKey(m.sender_handle) === reportKey)
            .sort((a, b) => sentTime(b) - sentTime(a))[0]?.sender_handle;
    if (reportKey) {
      allNormalizedHandles.forEach(normalizedHandle => {
        if (engineHandleKey(normalizedHandle) === reportKey) {
          allNormalizedHandles.delete(normalizedHandle);
        }
      });
      if (moderatorsHandle !== undefined) {
        const normalizedModerators = normalizeHandleForKey(moderatorsHandle);
        allNormalizedHandles.add(normalizedModerators);
        firstSeenHandleByNormalized.set(normalizedModerators, moderatorsHandle);
      }
    }

    return Array.from(allNormalizedHandles)
      .map(normalizedHandle => {
        const existingContact = contactByNormalizedHandle.get(normalizedHandle);
        const displayHandle =
          existingContact?.handle ??
          firstSeenHandleByNormalized.get(normalizedHandle) ??
          normalizedHandle;

        const isModerators =
          reportKey !== '' && engineHandleKey(normalizedHandle) === reportKey;
        const baseContact = existingContact || {
          id: displayHandle, // Use handle as ID if no contact exists
          name: displayHandle,
          handle: displayHandle,
        };
        const contact: Contact = isModerators
          ? { ...baseContact, name: MODERATORS_NAME, moderators: true }
          : baseContact;

        const belongs = conversationHandleMatcher(
          normalizedHandle,
          reportKey,
          normalizeHandleForKey,
        );
        const contactMessages = allMessages.filter(
          m => belongs(m.sender_handle) || m.recipient_handles.some(belongs),
        );

        let lastMessage: Message | undefined;
        if (contactMessages.length > 0) {
          // The most recently sent message.
          const latest = contactMessages.reduce((prev, current) =>
            sentTime(prev) > sentTime(current) ? prev : current,
          );
          const isSentMessage =
            normalizeHandleForKey(latest.sender_handle) === normalizedMyHandle;

          lastMessage = {
            id: latest.id,
            text: latest.text,
            sender: isSentMessage ? 'me' : latest.sender_handle,
            sentAt: new Date(sentTime(latest)).toISOString(),
            deliveredAt: toIso(deliveredTime(latest, isSentMessage)),
          };
        }

        const unreadCount = contactMessages.filter(
          m =>
            normalizeHandleForKey(m.sender_handle) !== normalizedMyHandle &&
            isUnread(readState, normalizedHandle, receivedTime(m)),
        ).length;

        return {
          contact,
          lastMessage,
          unreadCount,
        };
      })
      .sort((a, b) => {
        // Most recently sent conversation first.
        const timeA = a.lastMessage
          ? new Date(a.lastMessage.sentAt).getTime()
          : 0;
        const timeB = b.lastMessage
          ? new Date(b.lastMessage.sentAt).getTime()
          : 0;
        return timeB - timeA;
      });
  }

  async markConversationRead(handle: string) {
    const key = normalizeHandleForKey(handle);
    const { all, status } = await getMessagesSnapshot();
    const normalizedMyHandle = normalizeHandleForKey(status.handle);
    const matches = conversationHandleMatcher(
      handle,
      await reportHandleKey(),
      normalizeHandleForKey,
    );
    // The messages getConversations counts as unread for this conversation.
    const newestReceivedAt = all
      .filter(
        m =>
          normalizeHandleForKey(m.sender_handle) !== normalizedMyHandle &&
          (matches(m.sender_handle) || m.recipient_handles.some(matches)),
      )
      .reduce<number | null>(
        (newest, m) => Math.max(newest ?? 0, receivedTime(m)),
        null,
      );
    if (await this.readState.markRead(key, newestReceivedAt)) {
      DeviceEventEmitter.emit(READ_STATE_CHANGED_EVENT);
    }
  }
  canDeleteAccount() {
    return typeof deleteAccountMethod() === 'function';
  }

  async deleteAccount() {
    await ensureInitialized();
    const remove = deleteAccountMethod();
    if (typeof remove !== 'function') {
      throw new Error('Deleting an account needs a newer app build.');
    }
    await remove.call(BingleJsi);
    await this.readState.clear();
    const apns = NativeModules.BingleApns as
      { setBadgeCount?(count: number): void } | undefined;
    if (Platform.OS === 'ios' && typeof apns?.setBadgeCount === 'function') {
      // Also resets the count the notification extension adds to (bingle_ux_rn#180).
      apns.setBadgeCount(0);
    }
    // The engine stopped and deleted its state file: initialise afresh on the
    // next call, into first run. Last, as clearing the read state above
    // resolves its path through the current initialisation.
    initPromise = null;
  }

  async getUnreadTotal() {
    const conversations = await this.getConversations();
    return conversations.reduce(
      (total, conversation) => total + (conversation.unreadCount ?? 0),
      0,
    );
  }

  async sendMessageToHandle(handle: string, text: string) {
    await ensureInitialized();
    await BingleJsi.sendMessageToHandle(handle, {
      app: null,
      type: null,
      tag: null,
      response_tag: null,
      text: text,
      data: null,
    });

    // Record the message locally so it persists and is returned by getMessages()
    const status = await BingleJsi.keypairStatus();
    if (status.handle) {
      await BingleJsi.addMessage(
        status.handle,
        [handle],
        Date.now(),
        text,
        null,
      );
    }
  }

  async queueMessage(handle: string, text: string) {
    await ensureInitialized();
    // Backstop for a screen that didn't check: a blocked user can't be messaged.
    if ((await blockedHandleKeys()).has(engineHandleKey(handle))) {
      throw new Error(`Can't message a blocked user: ${handle}`);
    }
    await BingleJsi.queueMessage([handle], text);
  }

  // Whether the transport is up for sending (bingle_rust #31/#43). Returns false
  // when not listening or NatType == NoConnection (no probe), otherwise reflects
  // Algorand-node reachability. The engine ignores `forceRecheck`; queuing a
  // message is what wakes the sender (bingle_ux_rn#43).
  async networkAvailable(forceRecheck: boolean) {
    await ensureInitialized();
    return BingleJsi.networkAvailable(forceRecheck);
  }

  // Whether the Algorand node has answered this session (issue bingle_ux_rn#204). The
  // engine's keypair status is a fresh account read for an unfunded or funded
  // account, and for an active one a memo set by a read earlier in the session;
  // during a node outage it is the last-known status flagged `stale`, or a
  // NoBlockchain error. No keypair means nothing was read.
  async algorandReachable() {
    await ensureInitialized();
    try {
      const resp = await BingleJsi.keypairStatus();
      // Compared as a string: the engine's status values are strings, and the
      // enum is not available everywhere (the Jest mock leaves it out).
      return String(resp.status) !== 'None' && resp.stale !== true;
    } catch {
      return false;
    }
  }

  async handleLookup(handle: string) {
    await ensureInitialized();
    try {
      const id = await BingleJsi.handleLookup(handle);
      return id ? { id } : null;
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      console.info('Handle lookup failed:', error);
      return null;
    }
  }

  async handleLookupPartial(handle: string) {
    await ensureInitialized();
    try {
      const result = await BingleJsi.handleLookupPartial(handle);
      return result
        ? { id: result.id, canonicalHandle: result.canonical_handle }
        : null;
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      // NotFound (no registered handle starts with this prefix) is a normal
      // "no match" outcome for a partial search, not an error to surface.
      console.info('Partial handle lookup failed:', error);
      return null;
    }
  }

  async handleLookupMatches(prefix: string, limit = HANDLE_SEARCH_LIMIT) {
    await ensureInitialized();
    try {
      const [matches, blockedKeys] = await Promise.all([
        BingleJsi.handleLookupMatches(prefix, limit),
        blockedHandleKeys(),
      ]);
      // A blocked user doesn't appear in search results.
      return matches
        .filter(m => !blockedKeys.has(engineHandleKey(m.canonical_handle)))
        .map(m => ({
          id: m.id,
          canonicalHandle: m.canonical_handle,
          exact: m.exact,
        }));
    } catch (error: any) {
      if (error?.message?.includes('NoBlockchain')) {
        DeviceEventEmitter.emit('bingle:blockchainError');
        throw new Error('NoBlockchain');
      }
      console.info('Handle search failed:', error);
      return [];
    }
  }

  async foregrounding() {
    await this.notifyLifecycle('foregrounding');
  }

  async backgrounding() {
    await this.notifyLifecycle('backgrounding');
  }

  async networkChange() {
    await this.notifyLifecycle('networkChange');
  }

  async setStoreAndForward(send: boolean, receive: boolean) {
    await ensureInitialized();
    await BingleJsi.setStoreAndForward(send, receive);
  }

  async setNotify(enabled: boolean, gatewayUrl: string | null) {
    await ensureInitialized();
    await BingleJsi.setNotify(enabled, gatewayUrl);
  }

  async setGlobalBlock(enabled: boolean) {
    await ensureInitialized();
    await BingleJsi.setGlobalBlock(enabled);
    // Moderator-blocked senders are hidden only while the blocklist is on
    // (bingle_ux_rn#214), so invalidate any in-flight snapshot taken before the switch.
    messageEventVersion += 1;
  }

  async getMessagingSettings(): Promise<MessagingSettings> {
    await ensureInitialized();
    return BingleJsi.messagingSettings();
  }

  // Forward an app-lifecycle transition to the native engine. Unlike the other
  // methods this must not trigger a full init on a background event before the
  // app is ready, so we skip the call (rather than await ensureInitialized) when
  // the engine has never been initialised — there is nothing to notify yet. The
  // methods are new in bingle_rust PR bingle_ux_rn#51 and the `BingleJsi` binding does not
  // type them (and an older/Android bridge may lack them), so we feature-detect
  // and swallow errors: lifecycle hints are best-effort, and the native
  // fallbacks (issue bingle_ux_rn#50) self-heal if one is dropped. networkChange (bingle_ux_rn#211) is
  // the same kind of hint: a missed one only waits for the engine's own hold.
  private async notifyLifecycle(
    method: 'foregrounding' | 'backgrounding' | 'networkChange',
  ) {
    if (!initPromise) {
      return;
    }
    const native = BingleJsi as unknown as Partial<
      Record<
        'foregrounding' | 'backgrounding' | 'networkChange',
        () => Promise<void>
      >
    >;
    const fn = native[method];
    if (typeof fn !== 'function') {
      return;
    }
    try {
      await fn.call(BingleJsi);
    } catch (error) {
      console.info(`BingleJsi.${method}() failed:`, error);
    }
  }
}

export const client: BingleClient = new JsiBingleClient();
