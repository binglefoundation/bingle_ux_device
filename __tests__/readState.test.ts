import RNFS from 'react-native-fs';
import {
  isUnread,
  readUpTo,
  ReadState,
  ReadStateStore,
} from '../src/api/readState';

const PATH = '/tmp/read_state_testnet.json';

// A file system that keeps what is written, so a second store can read what a
// first one saved, as across an app restart.
const installMemoryFs = (initial: Record<string, string> = {}) => {
  const files = new Map(Object.entries(initial));
  (RNFS.exists as jest.Mock).mockImplementation(async (path: string) =>
    files.has(path),
  );
  (RNFS.readFile as jest.Mock).mockImplementation(async (path: string) => {
    const content = files.get(path);
    if (content === undefined) {
      throw new Error(`ENOENT: ${path}`);
    }
    return content;
  });
  (RNFS.writeFile as jest.Mock).mockImplementation(
    async (path: string, content: string) => {
      files.set(path, content);
    },
  );
  return files;
};

const storeAt = (now: () => number) =>
  new ReadStateStore(async () => PATH, now);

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
    const files = installMemoryFs();
    const store = storeAt(() => 2000);

    expect(await store.get()).toEqual({ since: 2000, lastRead: {} });
    expect(JSON.parse(files.get(PATH)!)).toEqual({ since: 2000, lastRead: {} });
  });

  it('marks a conversation read and keeps it across a restart', async () => {
    installMemoryFs();
    let now = 2000;
    await storeAt(() => now).get();
    now = 3000;
    await storeAt(() => now).markRead('bob');

    now = 9000;
    const restarted = await storeAt(() => now).get();
    expect(restarted).toEqual({ since: 2000, lastRead: { bob: 3000 } });
  });

  it('never moves a last-read time backwards', async () => {
    installMemoryFs({
      [PATH]: JSON.stringify({ since: 1000, lastRead: { bob: 5000 } }),
    });
    await storeAt(() => 4000).markRead('bob');

    expect((await storeAt(() => 4000).get()).lastRead.bob).toBe(5000);
  });

  it('drops malformed entries and starts afresh from a corrupt file', async () => {
    installMemoryFs({
      [PATH]: JSON.stringify({
        since: 1000,
        lastRead: { bob: 5000, carol: 'soon' },
      }),
    });
    expect(await storeAt(() => 0).get()).toEqual({
      since: 1000,
      lastRead: { bob: 5000 },
    });

    installMemoryFs({ [PATH]: 'not json' });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await storeAt(() => 7000).get()).toEqual({
      since: 7000,
      lastRead: {},
    });
  });

  it('loads the file once for concurrent callers', async () => {
    installMemoryFs();
    const store = storeAt(() => 2000);

    const [first, second] = await Promise.all([store.get(), store.get()]);

    expect(first).toBe(second);
    expect(RNFS.writeFile).toHaveBeenCalledTimes(1);
  });
});
