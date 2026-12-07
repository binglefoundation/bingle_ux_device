jest.mock('react-native-fs', () => ({
  LibraryDirectoryPath: '/tmp',
  DocumentDirectoryPath: '/tmp',
  exists: jest.fn(async () => true),
  mkdir: jest.fn(async () => undefined),
  readFile: jest.fn(async () => ''),
  writeFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
  readDir: jest.fn(async () => []),
  moveFile: jest.fn(async () => undefined),
}));

class MockBingleJsiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

jest.mock('react-native-bingle-jsi', () => ({
  initBingleJsi: jest.fn(async () => undefined),
  stopListening: jest.fn(async () => undefined),
  ContactSource: { Manual: 'Manual', Received: 'Received' },
  JsiKeypairStatus: {
    Active: 'ACTIVE',
    None: 'None',
    Unfunded: 'UNFUNDED',
    Funded: 'FUNDED',
  },
  BingleJsi: {
    init: jest.fn(async () => undefined),
    start: jest.fn(async () => undefined),
    stop: jest.fn(async () => undefined),
    isStarted: jest.fn(async () => true),
    startListening: jest.fn(async () => undefined),
    shutdown: jest.fn(async () => undefined),
    keypairStatus: jest.fn(async () => ({
      status: 'ACTIVE',
      required_algo: 0,
      id: 'MOCK_ALGO_ID',
      handle: 'mock-handle',
      passphrase: null,
      relay: false,
      static_ip: null,
      stun_servers: null,
      log_level: 'debug',
      app_id: null,
      asset_id: null,
      handle_cache_expiry_secs: null,
      debug: false,
    })),
    getNatType: jest.fn(async () => ({ nat_type: 'Unknown' })),
    version: jest.fn(async () => ({
      version: '0.2.5',
      git_sha: 'abc1234',
      build_timestamp: '2026-07-27T00:00:00Z',
      build_number: '42',
    })),
    getContacts: jest.fn(async () => []),
    addContact: jest.fn(async () => undefined),
    blockContact: jest.fn(async () => undefined),
    unblockContact: jest.fn(async () => undefined),
    getBlockedContacts: jest.fn(async () => []),
    getModeratorBlockedContacts: jest.fn(async () => []),
    getMessages: jest.fn(async () => []),
    sendMessageToId: jest.fn(async () => undefined),
    sendMessageToHandle: jest.fn(async () => undefined),
    queueMessage: jest.fn(async () => undefined),
    networkAvailable: jest.fn(async () => true),
    // The signed notify /register body (bingle_rust #392).
    buildNotifyRegisterRequest: jest.fn(async (token, env, topic) => ({
      v: 2,
      iss: 'MOCKADDRESS',
      token,
      env,
      ...(topic ? { topic } : {}),
      nonce: 'mock-nonce',
      exp: 1893456000,
      sig: 'mock-sig',
    })),
    // App-store registration co-signing (bingle_rust #344).
    signRegistrationGroup: jest.fn(async () => []),
    beginRecoveryKeypair: jest.fn(async () => ({
      id: 'MOCK_RECOVERY_ID',
      passphrase: 'mock recovery phrase',
    })),
    signRecoveryGroup: jest.fn(async () => []),
    completeRecoveryKeypair: jest.fn(async () => ({
      id: 'MOCK_RECOVERY_ID',
      passphrase: 'mock recovery phrase',
    })),
    addMessage: jest.fn(async () => undefined),
    handleLookup: jest.fn(async () => ({
      handle: 'mock-handle',
      id: 'MOCK_ALGO_ID',
    })),
    handleLookupPartial: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      canonical_handle: 'Mock_Handle',
    })),
    // Handle search (bingle_rust #390).
    handleLookupMatches: jest.fn(async () => [
      { id: 'MOCK_ALGO_ID', canonical_handle: 'Mock_Handle', exact: false },
    ]),
    generateKeypair: jest.fn(async () => undefined),
    // Replacing a synced Keychain key (bingle_rust #452).
    generateKeypairReplacing: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    importKeypairReplacing: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    importKeypair: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    inspectPassphrase: jest.fn(async () => ({
      status: 'ACTIVE',
      id: 'MOCK_ALGO_ID',
      handle: 'mock-handle',
      required_algo: null,
      stale: false,
    })),
    registerKeypair: jest.fn(async () => undefined),
    foregrounding: jest.fn(async () => undefined),
    backgrounding: jest.fn(async () => undefined),
    networkChange: jest.fn(async () => undefined),
    setStoreAndForward: jest.fn(async () => undefined),
    setNotify: jest.fn(async () => undefined),
    setGlobalBlock: jest.fn(async () => undefined),
    // Key storage (bingle_rust #385, #466) and the sealed state file (bingle_rust #459).
    keyStorageStatus: jest.fn(async () => ({
      backend: 'keychain',
      device_only: true,
      sync_choice_pending: false,
      phrase_backed_up: true,
      reinstall_detected: false,
      stored_address: null,
      install_count: 1,
      last_install_at: null,
    })),
    setDeviceOnly: jest.fn(async () => undefined),
    markPhraseBackedUp: jest.fn(async () => undefined),
    restoreStoredKey: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    exportKeypair: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    stateFileStatus: jest.fn(async () => 'sealed'),
    forgetStateKey: jest.fn(async () => undefined),
    appRecord: jest.fn(async () => null),
    setAppRecord: jest.fn(async () => undefined),
    removeAppRecord: jest.fn(async () => undefined),
    openStateWithRecoveryPhrase: jest.fn(async () => ({
      id: 'MOCK_ALGO_ID',
      passphrase: 'mock passphrase',
    })),
    load: jest.fn(async () => undefined),
    messagingSettings: jest.fn(async () => ({
      store_and_forward_send: false,
      store_and_forward_receive: false,
      notify_on_giveup: false,
      notify_gateway_url: null,
      global_block: true,
    })),
  },
  BingleJsiError: MockBingleJsiError,
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn(async () => ''),
}));

// The registration native modules (issue bingle_ux_rn#90). Tests of src/registration/ios inject fakes into the
// classes; these keep the native packages from loading under jest.
jest.mock('react-native-iap', () => ({
  initConnection: jest.fn(async () => true),
  verifyAppOwnership: jest.fn(async () => ({
    status: 'unknown',
    storeId: 'apple',
  })),
}));

jest.mock('@pagopa/io-react-native-integrity', () => ({
  isAttestationServiceAvailable: jest.fn(async () => false),
  generateHardwareKey: jest.fn(async () => ''),
  getAttestation: jest.fn(async () => ''),
  generateHardwareSignatureWithAssertion: jest.fn(async () => ''),
}));

// NetInfo is native (bingle_ux_rn#211); its own mock reports a connected cellular network
// and never calls a listener.
// Shaped like the real ES module, whose default export the app loads.
jest.mock('@react-native-community/netinfo', () => {
  const mock = require('@react-native-community/netinfo/jest/netinfo-mock.js');
  return { __esModule: true, default: mock, ...mock };
});
