// Age assurance (#54): for a flavour that sets `age_restrictions`, read the
// user's age range from the App Store where a region's law requires it, and
// stop users under 13.
//
// The laws (Louisiana's HB 570, Utah's App Store Accountability Act) put duties
// on every app distributed through an app store: check the age category, and
// for a minor the parent's consent, through the store's data, and use that
// data for nothing else. Apple's Declared Age Range API (iOS 26 and later)
// says whether the user's region requires it, and asks the user to share an
// age range. A minor in those regions needs a parent's approval to download an
// app, which Apple handles, so a shared range of 13 or over continues.
//
// What the app keeps: only the outcome and when it was checked, in a
// device-only file. It is never sent anywhere, and it is deleted with the
// account. A passed check isn't asked again for 12 months, the most often
// Utah's law lets an app ask.
import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { deviceFilePath } from './deviceStorage';

export const MINIMUM_AGE = 13;
const RECHECK_MS = 365 * 24 * 60 * 60 * 1000;

export type AgeRequirements = {
  // False when the framework is missing (before iOS 26.2) or can't say.
  available: boolean;
  // Whether the user's region requires the app to ask.
  required: boolean;
};

export type AgeRangeResult =
  | { kind: 'unavailable' }
  | { kind: 'declined' }
  | {
      kind: 'shared';
      lowerBound: number | null;
      upperBound: number | null;
    };

export type AgeRangeModule = {
  requirements(): Promise<AgeRequirements>;
  requestAgeRange(): Promise<AgeRangeResult>;
};

// The outcome of a check, as the app acts on it:
// - `allowed`: in a region with requirements, a shared range of 13 or over;
// - `notRequired`: the region has no requirements;
// - `unavailable`: iOS can't say (before iOS 26.2), so the store has no age
//   data to give;
// - `under13`, `declined`, `failed`: stop at the age check screen.
export type AgeOutcome =
  'allowed' | 'notRequired' | 'unavailable' | 'under13' | 'declined' | 'failed';

export type BlockingOutcome = 'under13' | 'declined' | 'failed';

export const blocksApp = (outcome: string): outcome is BlockingOutcome =>
  outcome === 'under13' || outcome === 'declined' || outcome === 'failed';

// A shared range is under 13 when its upper bound is below 13. With gates at
// 13, 16 and 18, an under-13 range is 0 to 12.
export const outcomeOfRange = (result: AgeRangeResult): AgeOutcome => {
  switch (result.kind) {
    case 'unavailable':
      return 'unavailable';
    case 'declined':
      return 'declined';
    case 'shared':
      return result.upperBound !== null && result.upperBound < MINIMUM_AGE
        ? 'under13'
        : 'allowed';
  }
};

export type AgeRecord = {
  outcome: 'allowed' | 'under13';
  // When the range was read, in milliseconds since the epoch.
  checkedAt: number;
};

export type AgeRecordStore = {
  read(): Promise<AgeRecord | null>;
  write(record: AgeRecord): Promise<void>;
  clear(): Promise<void>;
};

const parseRecord = (text: string): AgeRecord | null => {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const record = value as Record<string, unknown>;
    if (
      (record.outcome !== 'allowed' && record.outcome !== 'under13') ||
      typeof record.checkedAt !== 'number'
    ) {
      return null;
    }
    return { outcome: record.outcome, checkedAt: record.checkedAt };
  } catch {
    return null;
  }
};

const RECORD_FILE = 'age_check.json';

// Kept in device_only/, so it is never backed up.
export const ageRecordFile = (): AgeRecordStore => ({
  read: async () => {
    const path = await deviceFilePath(RECORD_FILE);
    return (await RNFS.exists(path))
      ? parseRecord(await RNFS.readFile(path, 'utf8'))
      : null;
  },
  write: async record => {
    await RNFS.writeFile(
      await deviceFilePath(RECORD_FILE),
      JSON.stringify(record),
      'utf8',
    );
  },
  clear: async () => {
    const path = await deviceFilePath(RECORD_FILE);
    if (await RNFS.exists(path)) {
      await RNFS.unlink(path);
    }
  },
});

export const nativeAgeRange = (): AgeRangeModule | null =>
  Platform.OS === 'ios'
    ? ((NativeModules.BingleAgeRange as AgeRangeModule | undefined) ?? null)
    : null;

export type AgeCheckDeps = {
  native: AgeRangeModule | null;
  store: AgeRecordStore;
  now: () => number;
};

// Runs the check. `ask` is false for the check at launch, which uses a record
// from the last 12 months when there is one, and true when the user taps Check
// again, which always asks.
export const runAgeCheck = async (
  deps: AgeCheckDeps,
  ask: boolean,
): Promise<AgeOutcome> => {
  const { native, store, now } = deps;
  if (native === null) {
    return 'unavailable';
  }
  let requirements: AgeRequirements;
  try {
    requirements = await native.requirements();
  } catch (error) {
    console.warn('Could not read the age range requirements:', error);
    return 'unavailable';
  }
  if (!requirements.available) {
    console.log('Age range: not available on this iOS version.');
    return 'unavailable';
  }
  if (!requirements.required) {
    return 'notRequired';
  }
  if (!ask) {
    let record: AgeRecord | null = null;
    try {
      record = await store.read();
    } catch (error) {
      console.warn('Could not read the age check record:', error);
    }
    if (record !== null && now() - record.checkedAt < RECHECK_MS) {
      return record.outcome;
    }
  }
  let outcome: AgeOutcome;
  try {
    outcome = outcomeOfRange(await native.requestAgeRange());
  } catch (error) {
    console.warn('Could not read the age range:', error);
    return 'failed';
  }
  console.log(`Age range check: ${outcome}.`);
  if (outcome === 'allowed' || outcome === 'under13') {
    try {
      await store.write({ outcome, checkedAt: now() });
    } catch (error) {
      console.warn('Could not save the age check record:', error);
    }
  }
  return outcome;
};
