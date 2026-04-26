import {
  BingleJsi,
  initBingleJsi,
  BingleJsiConfig,
  KeypairStatus as JsiKeypairStatus,
  ContactSource
} from 'react-native-bingle-jsi';

import {
  NativeEventEmitter,
    NativeModules,
    DeviceEventEmitter,
} from 'react-native';

import RNFS from 'react-native-fs';

export type KeypairStatus = 'ACTIVE' | 'None' | 'UNFUNDED' | 'FUNDED';

export interface Contact {
  id: string;
  name: string;
  handle: string;
  avatarUrl?: string;
}

export interface Message {
  id: string;
  text: string;
  sender: 'me' | string;
  timestamp: string;
}

export interface BingleClient {
  getKeypairStatus(): Promise<{ status: KeypairStatus; requiredAlgo?: number; address?: string }>;
  generateKeypair(): Promise<void>;
  registerKeypair(handle: string): Promise<void>;
  getNatType(): Promise<string>;
  getContacts(): Promise<Contact[]>;
  addContact(contact: Omit<Contact, 'id'>): Promise<Contact>;
  getMessages(handle: string): Promise<Message[]>;
  sendMessageToHandle(handle: string, text: string): Promise<void>;
  handleLookup(handle: string): Promise<{ id: string } | null>;
}

const localPath = `${RNFS.LibraryDirectoryPath}/Application Support/bingle_state.json`;
console.log('localPath', localPath);

const defaultConfig: BingleJsiConfig = {
  handle: null,
  passphrase: null,
  relay: false,
  static_ip: null,
  stun_servers: null,
  stun_servers_file: "/Users/dev/dev/bingle_rust_branches/master/stunservers.txt",
  node_file: "/Users/dev/dev/bingle_ux_rn/nodely_staging_testnet_node.json",
  log_level: 'debug',
  app_id: null,
  asset_id: null,
  handle_cache_expiry_secs: null,
  debug: true,
  local: localPath,
};

let initialized = false;

async function ensureInitialized() {
  if (!initialized) {
    // Forward backend log messages to the JS console via native events
    if (NativeModules.BingleJsi) {
      const emitter = new NativeEventEmitter(NativeModules.BingleJsi);
      emitter.addListener('onLog', (event: { timestamp: number; level: string; message: string }) => {
        const ts = new Date(event.timestamp).toISOString();
        const line = `[Bingle/${event.level}] ${ts} ${event.message}`;
        switch (event.level) {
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
      });

      emitter.addListener('onMessage', (event: any) => {
        console.log('[Bingle/Message]', event);
        DeviceEventEmitter.emit('bingle:onMessage', event);
      });

      emitter.addListener('onListening', (event: { listening: boolean; nat_type: string }) => {
        console.log('[Bingle/Listening]', event);
        DeviceEventEmitter.emit('bingle:onListening', event);
      });

      // Android might not have setLogCallback implemented yet
      if (typeof BingleJsi.setLogCallback === 'function') {
        await BingleJsi.setLogCallback('INFO');
        console.log(' Log callback registered.');
      }

    } else {
      console.warn('BingleJsi native module not found; event listeners skipped.');
    }

    await initBingleJsi(defaultConfig);
    console.log('Initialization complete.')

    if (typeof BingleJsi.setListeningCallback === 'function') {
      await BingleJsi.setListeningCallback();
      console.log('Listening callback registered.');
    }

    if (typeof BingleJsi.setMessageCallback === 'function') {
      await BingleJsi.setMessageCallback();
      console.log('Message callback registered.');
    }

    initialized = true;
  }
}

const mapStatus = (s: JsiKeypairStatus): KeypairStatus => {
  switch (s) {
    case JsiKeypairStatus.Active: return 'ACTIVE';
    case JsiKeypairStatus.None: return 'None';
    case JsiKeypairStatus.Unfunded: return 'UNFUNDED';
    case JsiKeypairStatus.Funded: return 'FUNDED';
    default: return 'None';
  }
};

class JsiBingleClient implements BingleClient {
  async getKeypairStatus() {
    await ensureInitialized();
    const resp = await BingleJsi.keypairStatus();
    const status = mapStatus(resp.status as JsiKeypairStatus);

    if (status === 'ACTIVE') {
      const started = await BingleJsi.isStarted();
      if (!started) {
        console.log('Keypair status ACTIVE but Bingle not started. Starting now...');
        await BingleJsi.start();
      }
    }

    return {
      status,
      requiredAlgo: resp.required_algo ?? undefined,
      address: resp.id ?? undefined,
    };
  }

  async generateKeypair() {
    await ensureInitialized();
    await BingleJsi.generateKeypair();
  }

  async registerKeypair(handle: string) {
    await ensureInitialized();
    await BingleJsi.registerKeypair(handle);
  }

  async getNatType() {
    await ensureInitialized();
    const resp = await BingleJsi.getNatType();
    return resp.nat_type;
  }

  async getContacts() {
    await ensureInitialized();
    const contacts = await BingleJsi.getContacts();
    return contacts.map(c => ({
      id: c.id,
      name: c.handle, // JsiContact doesn't have a 'name' field, using handle
      handle: c.handle,
    }));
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

  async getMessages(handle: string) {
    await ensureInitialized();
    const all = await BingleJsi.getMessages();
    const status = await BingleJsi.keypairStatus();
    const myHandle = status.handle;

    return all
      .filter(m => m.sender_handle === handle || m.recipient_handles.includes(handle))
      .map(m => ({
        // Use a more stable ID based on content and timestamp to avoid random ID issues
        id: `${m.sender_handle}-${m.timestamp}-${m.text.substring(0, 32)}`,
        text: m.text,
        sender: m.sender_handle === myHandle ? 'me' : m.sender_handle,
        timestamp: new Date(m.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }));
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
        Math.floor(Date.now() / 1000),
        text
      );
    }
  }

  async handleLookup(handle: string) {
    await ensureInitialized();
    try {
      const id = await BingleJsi.handleLookup(handle);
      return id ? { id } : null;
    } catch (error) {
      console.error(`Handle lookup failed for ${handle}:`, error);
      return null;
    }
  }
}

export const client: BingleClient = new JsiBingleClient();
