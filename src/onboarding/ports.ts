// What onboarding (issue bingle_ux_rn#89) needs from the account keys, the store and storage. Each is an
// interface so the flow can be tested, and run in Detox on the Simulator, with fakes.
import type { Platform, UnsignedGroup } from './registrar';

// The new account's keys, created on the device before it is funded
// (binglefoundation/bingle_rust#344). The service never sees the seed.
export interface OnboardingAccount {
  // Whether this build's native core can create and co-sign an unfunded account.
  available(): boolean;
  // The local account's address, or null when there is none.
  currentAddress(): Promise<string | null>;
  // Creates the account offline and stores it; returns its address. Rejects with an error named
  // `ReplaceCancelled` when the user keeps a synced key it would have replaced (bingle_ux_rn#179).
  createAccount(): Promise<string>;
  // Checks a registration group against the expected template, including `register(handle)`
  // with exactly this handle, and signs the client's transactions with the account's key; base64
  // signed transactions in `sign_indexes` order.
  signRegistration(group: UnsignedGroup, handle: string): Promise<string[]>;
  // For handle clash recovery: the fresh account the lost registration moves to, kept beside the
  // current one; returns its address. It is the same account on every call until
  // completeRecovery, so an interrupted recovery resumes. A recovery that fails is atomic, so
  // the account is still unused when it is offered again with another handle.
  beginRecovery(): Promise<string>;
  // Checks a recovery group for this handle and signs each client transaction with the key of
  // its sender: the old key, and the recovery account the group moves to.
  signRecovery(group: UnsignedGroup, handle: string): Promise<string[]>;
  // Makes the recovery account current, once its recovery has won its handle.
  completeRecovery(): Promise<void>;
  // The current account's recovery phrase, for the backup step.
  recoveryPhrase(): Promise<string>;
}

export interface RegistrationBinding {
  readonly address: string;
  readonly handle: string;
}

// The outcome of the store's purchase sheet (Android).
export type PurchaseOutcome = 'purchased' | 'cancelled' | 'pending';

// Android's paywall: the registration product, bought through Play Billing (bingle_ux_rn#93).
export interface Paywall {
  // The store's localised price string (`formattedPrice`), or null if the store has none.
  price(): Promise<string | null>;
  // Opens the store sheet for a purchase bound to the address.
  purchase(address: string): Promise<PurchaseOutcome>;
  // A purchase for the address that is still waiting for approval completes or not.
  awaitPending(address: string): Promise<PurchaseOutcome>;
}

// The platform's integrity proof and store evidence.
export interface RegistrationPlatform {
  readonly platform: Platform;
  // False when the device can't prove its integrity (the Simulator, an unsupported device, or a
  // failed verdict). The flow then shows the integrity failure state and never the paywall.
  integrityAvailable(): Promise<boolean>;
  // Whether this install is a beta (TestFlight) install, whose backup is mandatory.
  betaInstall(): Promise<boolean>;
  // The evidence for one registration request, bound to the address and handle.
  evidence(binding: RegistrationBinding): Promise<object>;
  // An invite code carried through the store install link, to pre-fill (Android).
  referrerInvite(): Promise<string | null>;
  // The paywall, on Android only.
  readonly paywall: Paywall | null;
}

// Thrown by `evidence` when the device fails its integrity check.
export class IntegrityError extends Error {
  constructor(message = 'This device could not be verified') {
    super(message);
    this.name = 'IntegrityError';
  }
}

// Registration progress, kept so an interrupted registration resumes on the next launch.
export interface OnboardingProgress {
  readonly address: string;
  readonly handle: string;
  readonly beta: boolean;
  readonly inviteCode?: string;
  readonly registrationId?: string;
  // The signed client transactions, kept until submitted so a restart can resend them.
  readonly signedTransactions?: readonly string[];
  // True while the registration is moving to a fresh account after losing its handle.
  readonly recovering?: boolean;
  // Registered, with the backup step still to do.
  readonly registered?: boolean;
}

export interface ProgressStore {
  read(): Promise<OnboardingProgress | null>;
  write(progress: OnboardingProgress): Promise<void>;
  clear(): Promise<void>;
}

// Where the recovery phrase is kept (bingle_ux_rn#141). iOS keeps it in the Keychain, and the user chooses
// between iCloud Keychain sync and this device only. A new key stays on this device until they
// choose, and the app asks again at launch while no choice is recorded.
export interface KeySync {
  // Whether this device offers the choice: false where the phrase stays in the state file.
  available(): Promise<boolean>;
  // Records the user's choice: sync through iCloud Keychain (true), or this device only (false).
  choose(sync: boolean): Promise<void>;
  // Records that the user confirmed the phrase is backed up.
  markBackedUp(): Promise<void>;
}

// Restoring an existing account from its recovery phrase (src/api/client.ts).
export interface AccountRestore {
  // Whether the phrase's account is registered on this build's network, without saving its key
  // (bingle_ux_rn#135). Rejects a malformed phrase as `restore` does.
  registered(phrase: string): Promise<boolean>;
  // Rejects with an error named `ReplaceCancelled` when the user keeps a synced key it would
  // have replaced (bingle_ux_rn#179).
  restore(phrase: string): Promise<void>;
}
