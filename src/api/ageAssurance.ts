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
//
// Screen Time's Communication Limits (#56): a parent can limit whom a child
// talks to, and a shared range says when that's on. A handle has no contact
// behind it for the parent to approve, so the app doesn't run with the limits
// on, rather than asking the parent about each new conversation.
//
// The check fails closed: when iOS can't say whether the region has
// requirements (an error, or the native module missing from an iOS build),
// the app uses the last outcome it saved in the past 12 months, and stops
// without one. iOS versions without the framework can't give the store's age
// data at all, so they go on.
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
      // Whether a parent has turned on Communication Limits. Missing from an
      // older native module, which is read as off.
      communicationLimits?: boolean;
    };

export type AgeRangeModule = {
  requirements(): Promise<AgeRequirements>;
  requestAgeRange(): Promise<AgeRangeResult>;
};

// The outcome of a check, as the app acts on it:
// - `allowed`: in a region with requirements, a shared range of 13 or over;
// - `notRequired`: the region has no requirements;
// - `unavailable`: iOS can't say (before iOS 26.2, or not iOS), so the store
//   has no age data to give;
// - `under13`, `communicationLimits`, `declined`, `failed`: stop at the age
//   check screen. `communicationLimits` is a minor whose parent has turned on
//   Screen Time's Communication Limits. `failed`
//   covers both an error from the sheet and requirements that couldn't be
//   read with no saved outcome to fall back on.
export type AgeOutcome =
  | 'allowed'
  | 'notRequired'
  | 'unavailable'
  | 'under13'
  | 'communicationLimits'
  | 'declined'
  | 'failed';

export type BlockingOutcome =
  'under13' | 'communicationLimits' | 'declined' | 'failed';

export const blocksApp = (outcome: string): outcome is BlockingOutcome =>
  outcome === 'under13' ||
  outcome === 'communicationLimits' ||
  outcome === 'declined' ||
  outcome === 'failed';

// A shared range is under 13 when its upper bound is below 13. With gates at
// 13, 16 and 18, an under-13 range is 0 to 12. Over 13, Communication Limits
// stop the app.
export const outcomeOfRange = (result: AgeRangeResult): AgeOutcome => {
  switch (result.kind) {
    case 'unavailable':
      return 'unavailable';
    case 'declined':
      return 'declined';
    case 'shared':
      if (result.upperBound !== null && result.upperBound < MINIMUM_AGE) {
        return 'under13';
      }
      return result.communicationLimits === true
        ? 'communicationLimits'
        : 'allowed';
  }
};

export type RecordedOutcome =
  'allowed' | 'under13' | 'communicationLimits' | 'notRequired';

const RECORDED: readonly string[] = [
  'allowed',
  'under13',
  'communicationLimits',
  'notRequired',
];

export type AgeRecord = {
  outcome: RecordedOutcome;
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
      typeof record.outcome !== 'string' ||
      !RECORDED.includes(record.outcome) ||
      typeof record.checkedAt !== 'number'
    ) {
      return null;
    }
    return {
      outcome: record.outcome as RecordedOutcome,
      checkedAt: record.checkedAt,
    };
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

// An iOS build without the native module can't check, so it stands in a
// module that fails, and the check fails closed. Elsewhere there's no store
// age data to read, so it returns null.
const missingModule: AgeRangeModule = {
  requirements: async () => {
    throw new Error('The BingleAgeRange native module is missing');
  },
  requestAgeRange: async () => {
    throw new Error('The BingleAgeRange native module is missing');
  },
};

export const nativeAgeRange = (): AgeRangeModule | null =>
  Platform.OS === 'ios'
    ? ((NativeModules.BingleAgeRange as AgeRangeModule | undefined) ??
      missingModule)
    : null;

export type AgeCheckDeps = {
  native: AgeRangeModule | null;
  store: AgeRecordStore;
  now: () => number;
};

// How long each native call may take before the check gives up on it, so a call
// that never answers can't hold start-up on the spinner (issue #87). Reading the
// requirements involves no one, so it gets 20 seconds. The request shows Apple's
// sheet and waits for the user, so it gets 2 minutes, long enough to read it.
// A call that runs out takes the same path as one that fails.
export const REQUIREMENTS_TIMEOUT_MS = 20 * 1000;
export const REQUEST_TIMEOUT_MS = 2 * 60 * 1000;

// Settles as `call` does, or rejects once `ms` pass with no answer, naming the
// call. The timer is cleared either way.
const withTimeout = <T>(call: Promise<T>, ms: number, name: string) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${name} didn't answer within ${ms / 1000} s`)),
      ms,
    );
    call.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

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
  // The saved outcome, if it is from the last 12 months.
  const recent = async (): Promise<AgeRecord | null> => {
    try {
      const record = await store.read();
      return record !== null && now() - record.checkedAt < RECHECK_MS
        ? record
        : null;
    } catch (error) {
      console.warn('Could not read the age check record:', error);
      return null;
    }
  };
  const save = async (outcome: RecordedOutcome) => {
    try {
      await store.write({ outcome, checkedAt: now() });
    } catch (error) {
      console.warn('Could not save the age check record:', error);
    }
  };
  let requirements: AgeRequirements;
  try {
    requirements = await withTimeout(
      native.requirements(),
      REQUIREMENTS_TIMEOUT_MS,
      'requirements()',
    );
  } catch (error) {
    console.warn('Could not read the age range requirements:', error);
    const record = await recent();
    const outcome = record === null ? 'failed' : record.outcome;
    console.log(`Age range check: ${outcome}, without the requirements.`);
    return outcome;
  }
  console.log(
    `Age range requirements: available ${requirements.available}, required ${requirements.required}.`,
  );
  if (!requirements.available) {
    console.log('Age range: not available on this iOS version.');
    return 'unavailable';
  }
  if (!requirements.required) {
    // Keep an age range read in the last 12 months, so a user who comes back
    // to a region with requirements isn't asked again within the year.
    const record = await recent();
    if (record === null || record.outcome === 'notRequired') {
      await save('notRequired');
    }
    return 'notRequired';
  }
  if (!ask) {
    const record = await recent();
    // A region with no requirements when it was saved says nothing now.
    if (record !== null && record.outcome !== 'notRequired') {
      console.log(`Age range check: ${record.outcome}, saved.`);
      return record.outcome;
    }
  }
  let outcome: AgeOutcome;
  try {
    outcome = outcomeOfRange(
      await withTimeout(
        native.requestAgeRange(),
        REQUEST_TIMEOUT_MS,
        'requestAgeRange()',
      ),
    );
  } catch (error) {
    console.warn('Could not read the age range:', error);
    return 'failed';
  }
  console.log(`Age range check: ${outcome}.`);
  if (
    outcome === 'allowed' ||
    outcome === 'under13' ||
    outcome === 'communicationLimits'
  ) {
    await save(outcome);
  }
  return outcome;
};
