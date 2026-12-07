// App records in the engine's state file (issue bingle_ux_rn#196): reading, writing, and
// moving each plain file the record replaces into it.
import RNFS from 'react-native-fs';
import { appRecordStore, AppRecords } from '../src/api/appRecords';

const LEGACY = '/tmp/read_state_testnet.json';

type Value = { since: number };
const sanitize = (value: unknown): Value | null =>
  typeof (value as Value)?.since === 'number' ? (value as Value) : null;

let files: Map<string, string>;
let saved: Map<string, string>;
let records: AppRecords;

beforeEach(() => {
  files = new Map();
  saved = new Map();
  records = {
    appRecord: jest.fn(async (name: string) => saved.get(name) ?? null),
    setAppRecord: jest.fn(async (name: string, json: string) => {
      saved.set(name, json);
    }),
    removeAppRecord: jest.fn(async (name: string) => {
      saved.delete(name);
    }),
  };
  (RNFS.exists as jest.Mock).mockImplementation(async (path: string) =>
    files.has(path),
  );
  (RNFS.readFile as jest.Mock).mockImplementation(async (path: string) => {
    const text = files.get(path);
    if (text === undefined) {
      throw new Error(`ENOENT ${path}`);
    }
    return text;
  });
  (RNFS.unlink as jest.Mock).mockImplementation(async (path: string) => {
    files.delete(path);
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

const store = () =>
  appRecordStore<Value>('read_state', () => LEGACY, sanitize, records);

describe('app records', () => {
  test('moves the old file into an empty record, then deletes the file', async () => {
    files.set(LEGACY, '{"since":5}');

    expect(await store().read()).toEqual({ since: 5 });

    expect(saved.get('read_state')).toBe('{"since":5}');
    expect(files.has(LEGACY)).toBe(false);
  });

  test('moves the old file when a missing record reads as undefined', async () => {
    // The iOS bridge resolves a missing record as undefined, not null.
    (records.appRecord as jest.Mock).mockResolvedValue(undefined);
    files.set(LEGACY, '{"since":5}');

    expect(await store().read()).toEqual({ since: 5 });

    expect(saved.get('read_state')).toBe('{"since":5}');
    expect(files.has(LEGACY)).toBe(false);
  });

  test('a record wins over an old file left behind, which is deleted', async () => {
    saved.set('read_state', '{"since":9}');
    files.set(LEGACY, '{"since":5}');

    expect(await store().read()).toEqual({ since: 9 });

    expect(records.setAppRecord).not.toHaveBeenCalled();
    expect(files.has(LEGACY)).toBe(false);
  });

  test('keeps the old file when the copy fails, to try again next time', async () => {
    files.set(LEGACY, '{"since":5}');
    (records.setAppRecord as jest.Mock).mockRejectedValue(
      new Error('StateLocked'),
    );

    await expect(store().read()).rejects.toThrow('StateLocked');

    expect(files.get(LEGACY)).toBe('{"since":5}');
  });

  test('drops an old file that is not JSON', async () => {
    files.set(LEGACY, 'not json');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await store().read()).toBeNull();

    expect(records.setAppRecord).not.toHaveBeenCalled();
    expect(files.has(LEGACY)).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  test('a value that fails the check reads as null', async () => {
    saved.set('read_state', '{"since":"soon"}');

    expect(await store().read()).toBeNull();
  });

  test('writes JSON, and removing takes the record and any old file', async () => {
    await store().write({ since: 7 });
    expect(saved.get('read_state')).toBe('{"since":7}');

    files.set(LEGACY, '{"since":5}');
    await store().remove();

    expect(saved.has('read_state')).toBe(false);
    expect(files.has(LEGACY)).toBe(false);
  });
});
