// The app's own records in the engine's state file (issue bingle_ux_rn#196, bingle_rust
// #471): named JSON values the engine keeps with the rest of the state, sealed
// when the state file is sealed, and deleted with the account. They replace
// plain files beside the state file that held the account's data.
//
// Each record replaces one file. The first read after the update copies the
// file into the record, then deletes the file; if the copy fails (for example
// while the device is locked) the file is kept and the copy is tried again at
// the next read. A file found after its record exists is a stale copy, and is
// deleted.
import RNFS from 'react-native-fs';

/** Where records are read and written: the client, or the engine directly
 * during start-up, before the client is ready. Passed in rather than imported,
 * since the client itself builds a store. */
export interface AppRecords {
  appRecord(name: string): Promise<string | null>;
  setAppRecord(name: string, json: string): Promise<void>;
  removeAppRecord(name: string): Promise<void>;
}

export interface AppRecordStore<T> {
  /** The record's value, or null when there is none or it can't be parsed. */
  read(): Promise<T | null>;
  /** Saves the value; resolves once it is on disk. */
  write(value: T): Promise<void>;
  /** Removes the record (and the file it replaced, if still there). */
  remove(): Promise<void>;
}

const parse = (name: string, json: string | null): unknown => {
  if (json == null) {
    return null;
  }
  try {
    return JSON.parse(json);
  } catch (error) {
    console.warn(`App record ${name} isn't valid JSON:`, error);
    return null;
  }
};

// Copies the file that held the record before bingle_ux_rn#196 into it, then deletes the
// file. Returns the record's JSON afterwards.
const migrate = async (
  records: AppRecords,
  name: string,
  legacyFile: string,
  json: string | null,
): Promise<string | null> => {
  if (!(await RNFS.exists(legacyFile))) {
    return json;
  }
  let migrated = json;
  if (json == null) {
    const text = await RNFS.readFile(legacyFile, 'utf8');
    if (parse(name, text) !== null) {
      await records.setAppRecord(name, text);
      migrated = text;
    }
  }
  await RNFS.unlink(legacyFile);
  return migrated;
};

/**
 * A record named `name` holding values of type T, which replaces the file at
 * `legacyFile()`. `sanitize` turns a parsed value into a T, or null when it
 * isn't one. Reads and writes go through `records`.
 */
export const appRecordStore = <T>(
  name: string,
  legacyFile: () => Promise<string> | string,
  sanitize: (value: unknown) => T | null,
  records: AppRecords,
): AppRecordStore<T> => ({
  read: async () => {
    const json = await migrate(
      records,
      name,
      await legacyFile(),
      await records.appRecord(name),
    );
    const value = parse(name, json);
    return value === null ? null : sanitize(value);
  },
  write: value => records.setAppRecord(name, JSON.stringify(value)),
  remove: async () => {
    await records.removeAppRecord(name);
    const file = await legacyFile();
    if (await RNFS.exists(file)) {
      await RNFS.unlink(file);
    }
  },
});
