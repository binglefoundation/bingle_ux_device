import RNFS from 'react-native-fs';
import { appRecordStore, AppRecords } from '../src/api/appRecords';
import {
  isUnread,
  readUpTo,
  ReadState,
  ReadStateStore,
  sanitizeReadState,
} from '../src/api/readState';

// The file the state was kept in before it became an app record (bingle_ux_rn#196); absent
// here, so these tests are about the record. Migration is in appRecords.test.ts.
const LEGACY = '/tmp/read_state_testnet.json';

// App records that keep what is written, so a second store can read what a
// first one saved, as across an app restart.
let saved: Map<string, string>;
let records: AppRecords;
const installRecords = (initial: Record<string, string> = {}) => {
  saved = new Map(Object.entries(initial));
  records = {
    appRecord: jest.fn(async (name: string) => saved.get(name) ?? null),
    setAppRecord: jest.fn(async (name: string, json: string) => {
      saved.set(name, json);
    }),
    removeAppRecord: jest.fn(async (name: string) => {
      saved.delete(name);
    }),
  };
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
};

const storeAt = (now: () => number) =>
  new ReadStateStore(
    appRecordStore('read_state', () => LEGACY, sanitizeReadState, records),
    now,
  );

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('unread rule', () => {
  const state: ReadState = { since: 1000, lastRead: { bob: 5000 } };

  it('counts a message received after the conversation was last read', () => {
    expect(isUnread(state, 'bob', 5001)).toBe(true);
    expect(isUnread(state, 'bob', 5000)).toBe(false);
    expect(readUpTo(state, 'bob')).toBe(5000);
  });

  it('treats a conversation never read as read up to the state creation', () => {
    expect(readUpTo(state, 'carol')).toBe(1000);
    expect(isUnread(state, 'carol', 999)).toBe(false);
    expect(isUnread(state, 'carol', 1001)).toBe(true);
  });
});

describe('ReadStateStore', () => {
  it('starts from now on first use, so the existing history counts as read', async () => {
    installRecords();
    const store = storeAt(() => 2000);

    expect(await store.get()).toEqual({ since: 2000, lastRead: {} });
    expect(JSON.parse(saved.get('read_state')!)).toEqual({
      since: 2000,
      lastRead: {},
    });
  });

  it('marks a conversation read and keeps it across a restart', async () => {
    installRecords();
    let now = 2000;
    await storeAt(() => now).get();
    now = 3000;
    expect(await storeAt(() => now).markRead('bob', 2500)).toBe(true);

    now = 9000;
    const restarted = await storeAt(() => now).get();
    expect(restarted).toEqual({ since: 2000, lastRead: { bob: 3000 } });
  });

  it('never moves a last-read time backwards', async () => {
    installRecords({
      read_state: JSON.stringify({ since: 1000, lastRead: { bob: 5000 } }),
    });
    await storeAt(() => 4000).markRead('bob', 5500);

    expect((await storeAt(() => 4000).get()).lastRead.bob).toBe(5000);
  });

  // Each save rewrites the engine's whole state file (issue #30).
  it('saves only when the conversation has a message newer than it was read', async () => {
    installRecords({
      read_state: JSON.stringify({ since: 1000, lastRead: { bob: 5000 } }),
    });
    let now = 6000;
    const store = storeAt(() => now);

    expect(await store.markRead('bob', 5500)).toBe(true);
    now = 8000;
    expect(await store.markRead('bob', 5500)).toBe(false);
    expect(await store.markRead('bob', 6000)).toBe(false);
    expect(records.setAppRecord).toHaveBeenCalledTimes(1);
    expect((await store.get()).lastRead.bob).toBe(6000);

    // A message arriving since then is new again.
    expect(await store.markRead('bob', 7000)).toBe(true);
    expect(records.setAppRecord).toHaveBeenCalledTimes(2);
    expect((await store.get()).lastRead.bob).toBe(8000);
  });

  it('saves nothing for a conversation with no received message', async () => {
    installRecords({ read_state: JSON.stringify({ since: 1, lastRead: {} }) });

    expect(await storeAt(() => 2000).markRead('carol', null)).toBe(false);
    expect(records.setAppRecord).not.toHaveBeenCalled();
  });

  it('drops malformed entries and starts afresh from a corrupt record', async () => {
    installRecords({
      read_state: JSON.stringify({
        since: 1000,
        lastRead: { bob: 5000, carol: 'soon' },
      }),
    });
    expect(await storeAt(() => 0).get()).toEqual({
      since: 1000,
      lastRead: { bob: 5000 },
    });

    installRecords({ read_state: 'not json' });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await storeAt(() => 7000).get()).toEqual({
      since: 7000,
      lastRead: {},
    });
  });

  it('loads the record once for concurrent callers', async () => {
    installRecords();
    const store = storeAt(() => 2000);

    const [first, second] = await Promise.all([store.get(), store.get()]);

    expect(first).toBe(second);
    expect(records.appRecord).toHaveBeenCalledTimes(1);
    expect(records.setAppRecord).toHaveBeenCalledTimes(1);
  });

  it('after a failed read, starts afresh in memory without saving over it', async () => {
    installRecords();
    (records.appRecord as jest.Mock).mockRejectedValue(new Error('locked'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await storeAt(() => 2000).get()).toEqual({
      since: 2000,
      lastRead: {},
    });
    expect(records.setAppRecord).not.toHaveBeenCalled();
  });

  it('clearing removes the record', async () => {
    installRecords({ read_state: JSON.stringify({ since: 1, lastRead: {} }) });

    await storeAt(() => 2000).clear();

    expect(saved.has('read_state')).toBe(false);
  });
});
