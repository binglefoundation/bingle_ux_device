import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';
import {
  type AgeCheckDeps,
  type AgeOutcome,
  type AgeRangeModule,
  type AgeRangeResult,
  type AgeRecord,
  type AgeRecordStore,
  type AgeRequirements,
  REQUEST_TIMEOUT_MS,
  REQUIREMENTS_TIMEOUT_MS,
  ageRecordFile,
  blocksApp,
  nativeAgeRange,
  outcomeOfRange,
  runAgeCheck,
} from '../src/api/ageAssurance';

const fs = RNFS as unknown as {
  exists: jest.Mock;
  readFile: jest.Mock;
  writeFile: jest.Mock;
  unlink?: jest.Mock;
};

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

const memoryStore = (initial: AgeRecord | null = null) => {
  let record = initial;
  const store: AgeRecordStore & { written: AgeRecord[] } = {
    written: [],
    read: jest.fn(async () => record),
    write: jest.fn(async next => {
      record = next;
      store.written.push(next);
    }),
    clear: jest.fn(async () => {
      record = null;
    }),
  };
  return store;
};

const native = (over: Partial<AgeRangeModule> = {}): AgeRangeModule => ({
  requirements: jest.fn(async () => ({ available: true, required: true })),
  requestAgeRange: jest.fn(async () => ({
    kind: 'shared' as const,
    lowerBound: 18,
    upperBound: null,
  })),
  ...over,
});

const deps = (over: Partial<AgeCheckDeps> = {}): AgeCheckDeps => ({
  native: native(),
  store: memoryStore(),
  now: () => NOW,
  ...over,
});

describe('outcomeOfRange (#54)', () => {
  it.each([
    [{ lowerBound: 0, upperBound: 12 }, 'under13'],
    [{ lowerBound: 13, upperBound: 15 }, 'allowed'],
    [{ lowerBound: 16, upperBound: 17 }, 'allowed'],
    [{ lowerBound: 18, upperBound: null }, 'allowed'],
    // No bounds at all says nothing about being under 13.
    [{ lowerBound: null, upperBound: null }, 'allowed'],
    // Communication Limits (#56) stop the app over 13; under 13 says so first.
    [
      { lowerBound: 13, upperBound: 15, communicationLimits: true },
      'communicationLimits',
    ],
    [
      { lowerBound: 18, upperBound: null, communicationLimits: true },
      'communicationLimits',
    ],
    [{ lowerBound: 0, upperBound: 12, communicationLimits: true }, 'under13'],
    [{ lowerBound: 16, upperBound: 17, communicationLimits: false }, 'allowed'],
  ])('reads %j as %s', (bounds, outcome) => {
    expect(outcomeOfRange({ kind: 'shared', ...bounds })).toBe(outcome);
  });

  it('passes on declined and unavailable', () => {
    expect(outcomeOfRange({ kind: 'declined' })).toBe('declined');
    expect(outcomeOfRange({ kind: 'unavailable' })).toBe('unavailable');
  });

  it('blocks the app only for under 13, Communication Limits, declined and failed', () => {
    expect(
      [
        'allowed',
        'notRequired',
        'unavailable',
        'pending',
        'under13',
        'communicationLimits',
        'declined',
        'failed',
      ].filter(blocksApp),
    ).toEqual(['under13', 'communicationLimits', 'declined', 'failed']);
  });
});

describe('runAgeCheck (#54)', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is unavailable without the native module (Android, or an old build)', async () => {
    await expect(runAgeCheck(deps({ native: null }), false)).resolves.toBe(
      'unavailable',
    );
  });

  it('is unavailable, and asks nothing, when iOS can say nothing', async () => {
    const module = native({
      requirements: jest.fn(async () => ({
        available: false,
        required: false,
      })),
    });
    await expect(runAgeCheck(deps({ native: module }), false)).resolves.toBe(
      'unavailable',
    );
    expect(module.requestAgeRange).not.toHaveBeenCalled();
  });

  describe('when the requirements can’t be read', () => {
    const failing = () =>
      native({
        requirements: jest.fn(async () => {
          throw new Error('no entitlement');
        }),
      });

    it('fails closed with no saved outcome', async () => {
      const module = failing();
      await expect(runAgeCheck(deps({ native: module }), false)).resolves.toBe(
        'failed',
      );
      expect(module.requestAgeRange).not.toHaveBeenCalled();
    });

    it.each([
      'allowed',
      'under13',
      'communicationLimits',
      'notRequired',
    ] as const)(
      'uses a %s outcome saved in the last 12 months',
      async recorded => {
        const store = memoryStore({
          outcome: recorded,
          checkedAt: NOW - 364 * DAY,
        });
        await expect(
          runAgeCheck(deps({ native: failing(), store }), false),
        ).resolves.toBe(recorded);
      },
    );

    it('fails closed when the saved outcome is 12 months old', async () => {
      const store = memoryStore({
        outcome: 'notRequired',
        checkedAt: NOW - 365 * DAY,
      });
      await expect(
        runAgeCheck(deps({ native: failing(), store }), false),
      ).resolves.toBe('failed');
    });

    it('fails closed on Check again too, with no saved outcome', async () => {
      await expect(
        runAgeCheck(deps({ native: failing() }), true),
      ).resolves.toBe('failed');
    });
  });

  it('asks nothing where the region has no requirements, and saves that', async () => {
    const module = native({
      requirements: jest.fn(async () => ({ available: true, required: false })),
    });
    const store = memoryStore();
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('notRequired');
    expect(module.requestAgeRange).not.toHaveBeenCalled();
    expect(store.written).toEqual([{ outcome: 'notRequired', checkedAt: NOW }]);
  });

  it.each(['allowed', 'under13'] as const)(
    'keeps a %s range from the last 12 months where the region has no requirements',
    async recorded => {
      const module = native({
        requirements: jest.fn(async () => ({
          available: true,
          required: false,
        })),
      });
      const store = memoryStore({
        outcome: recorded,
        checkedAt: NOW - DAY,
      });
      await expect(
        runAgeCheck(deps({ native: module, store }), false),
      ).resolves.toBe('notRequired');
      expect(store.written).toEqual([]);
      // Back in a region with requirements, the range is used without asking.
      (module.requirements as jest.Mock).mockResolvedValue({
        available: true,
        required: true,
      });
      await expect(
        runAgeCheck(deps({ native: module, store }), false),
      ).resolves.toBe(recorded);
      expect(module.requestAgeRange).not.toHaveBeenCalled();
    },
  );

  it('asks where the region now has requirements, though it had none when saved', async () => {
    const module = native();
    const store = memoryStore({ outcome: 'notRequired', checkedAt: NOW - DAY });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('allowed');
    expect(module.requestAgeRange).toHaveBeenCalledTimes(1);
  });

  it('asks, and records an allowed range with the time', async () => {
    const store = memoryStore();
    await expect(runAgeCheck(deps({ store }), false)).resolves.toBe('allowed');
    expect(store.written).toEqual([{ outcome: 'allowed', checkedAt: NOW }]);
  });

  it('records an under-13 range', async () => {
    const store = memoryStore();
    const module = native({
      requestAgeRange: jest.fn(async () => ({
        kind: 'shared' as const,
        lowerBound: null,
        upperBound: 12,
      })),
    });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('under13');
    expect(store.written).toEqual([{ outcome: 'under13', checkedAt: NOW }]);
  });

  it('records a range with Communication Limits on (#56)', async () => {
    const store = memoryStore();
    const module = native({
      requestAgeRange: jest.fn(async () => ({
        kind: 'shared' as const,
        lowerBound: 13,
        upperBound: 15,
        communicationLimits: true,
      })),
    });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('communicationLimits');
    expect(store.written).toEqual([
      { outcome: 'communicationLimits', checkedAt: NOW },
    ]);
  });

  it('records nothing when the user declines', async () => {
    const store = memoryStore();
    const module = native({
      requestAgeRange: jest.fn(async () => ({ kind: 'declined' as const })),
    });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('declined');
    expect(store.written).toEqual([]);
  });

  it('fails, recording nothing, when the sheet errors', async () => {
    const store = memoryStore();
    const module = native({
      requestAgeRange: jest.fn(async () => {
        throw new Error('network');
      }),
    });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('failed');
    expect(store.written).toEqual([]);
  });

  it.each([
    ['allowed', 'allowed'],
    ['under13', 'under13'],
    ['communicationLimits', 'communicationLimits'],
  ] as const)(
    'uses a %s record from the last 12 months without asking',
    async (recorded, outcome) => {
      const module = native();
      const store = memoryStore({
        outcome: recorded,
        checkedAt: NOW - 364 * DAY,
      });
      await expect(
        runAgeCheck(deps({ native: module, store }), false),
      ).resolves.toBe(outcome);
      expect(module.requestAgeRange).not.toHaveBeenCalled();
    },
  );

  it('asks again once the record is 12 months old', async () => {
    const module = native();
    const store = memoryStore({
      outcome: 'allowed',
      checkedAt: NOW - 365 * DAY,
    });
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('allowed');
    expect(module.requestAgeRange).toHaveBeenCalledTimes(1);
    expect(store.written).toEqual([{ outcome: 'allowed', checkedAt: NOW }]);
  });

  it('asks again when the user taps Check again, whatever the record', async () => {
    const module = native();
    const store = memoryStore({ outcome: 'under13', checkedAt: NOW - DAY });
    await expect(
      runAgeCheck(deps({ native: module, store }), true),
    ).resolves.toBe('allowed');
    expect(module.requestAgeRange).toHaveBeenCalledTimes(1);
  });

  it('still asks when the record can’t be read', async () => {
    const module = native();
    const store = memoryStore();
    (store.read as jest.Mock).mockRejectedValueOnce(new Error('locked'));
    await expect(
      runAgeCheck(deps({ native: module, store }), false),
    ).resolves.toBe('allowed');
    expect(module.requestAgeRange).toHaveBeenCalledTimes(1);
  });

  it('logs the outcome, never the range', async () => {
    const log = console.log as jest.Mock;
    const module = native({
      requestAgeRange: jest.fn(async () => ({
        kind: 'shared' as const,
        lowerBound: 13,
        upperBound: 15,
      })),
    });
    await runAgeCheck(deps({ native: module }), false);
    const text = log.mock.calls.flat().join(' ');
    expect(text).toContain('allowed');
    expect(text).not.toMatch(/13|15/);
  });

  // Issue #87: a native call that never answers must not hold start-up on the
  // spinner for good.
  describe('when a native call never answers', () => {
    const never = <T>() => jest.fn(() => new Promise<T>(() => {}));

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    // Runs the check, moving the clock on by `ms`, and gives its outcome.
    const settleAfter = async (
      check: Promise<AgeOutcome>,
      ms: number,
    ): Promise<AgeOutcome> => {
      let outcome: AgeOutcome | undefined;
      check.then(value => {
        outcome = value;
      });
      await jest.advanceTimersByTimeAsync(ms);
      if (outcome === undefined) {
        throw new Error(`the check hadn't finished after ${ms} ms`);
      }
      return outcome;
    };

    it('fails closed once the requirements time out, with no saved outcome', async () => {
      const module = native({ requirements: never<AgeRequirements>() });
      const check = runAgeCheck(deps({ native: module }), false);

      await expect(settleAfter(check, REQUIREMENTS_TIMEOUT_MS)).resolves.toBe(
        'failed',
      );
      expect(module.requestAgeRange).not.toHaveBeenCalled();
      expect(
        (console.warn as jest.Mock).mock.calls.flat().map(String).join(' '),
      ).toContain('requirements()');
    });

    it('uses an outcome saved in the last 12 months once the requirements time out', async () => {
      const store = memoryStore({
        outcome: 'allowed',
        checkedAt: NOW - 30 * DAY,
      });
      const check = runAgeCheck(
        deps({
          native: native({ requirements: never<AgeRequirements>() }),
          store,
        }),
        false,
      );

      await expect(settleAfter(check, REQUIREMENTS_TIMEOUT_MS)).resolves.toBe(
        'allowed',
      );
    });

    it('is still waiting just before the requirements time out', async () => {
      const check = runAgeCheck(
        deps({ native: native({ requirements: never<AgeRequirements>() }) }),
        false,
      );

      await expect(
        settleAfter(check, REQUIREMENTS_TIMEOUT_MS - 1),
      ).rejects.toThrow("hadn't finished");
      await jest.advanceTimersByTimeAsync(1);
    });

    it('fails, recording nothing, once the sheet times out', async () => {
      const store = memoryStore();
      const check = runAgeCheck(
        deps({
          native: native({ requestAgeRange: never<AgeRangeResult>() }),
          store,
        }),
        true,
      );

      await expect(settleAfter(check, REQUEST_TIMEOUT_MS)).resolves.toBe(
        'failed',
      );
      expect(store.written).toEqual([]);
    });

    it('gives the user the sheet longer than the requirements', async () => {
      const check = runAgeCheck(
        deps({ native: native({ requestAgeRange: never<AgeRangeResult>() }) }),
        true,
      );

      await expect(settleAfter(check, REQUIREMENTS_TIMEOUT_MS)).rejects.toThrow(
        "hadn't finished",
      );
      await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    });

    it('answers as before when the calls answer in time, leaving no timer running', async () => {
      const check = runAgeCheck(deps(), true);

      await expect(settleAfter(check, 0)).resolves.toBe('allowed');
      expect(jest.getTimerCount()).toBe(0);
    });
  });
});

describe('nativeAgeRange (#54)', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOS;
    delete NativeModules.BingleAgeRange;
    jest.restoreAllMocks();
  });

  it('fails closed on an iOS build without the native module', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    Platform.OS = 'ios';
    delete NativeModules.BingleAgeRange;
    await expect(
      runAgeCheck(deps({ native: nativeAgeRange() }), false),
    ).resolves.toBe('failed');
  });

  it('has no age data to read on Android', () => {
    Platform.OS = 'android';
    NativeModules.BingleAgeRange = native();
    expect(nativeAgeRange()).toBeNull();
  });
});

describe('ageRecordFile (#54)', () => {
  beforeEach(() => {
    fs.unlink = jest.fn(async () => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('keeps the record in device_only, and reads it back', async () => {
    const record = { outcome: 'allowed' as const, checkedAt: NOW };
    await ageRecordFile().write(record);
    const [path, text] = fs.writeFile.mock.calls[0];
    expect(path).toMatch(/\/device_only\/age_check\.json$/);
    expect(JSON.parse(text)).toEqual(record);
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce(text);
    await expect(ageRecordFile().read()).resolves.toEqual(record);
  });

  it('reads back a Communication Limits record', async () => {
    const record = { outcome: 'communicationLimits', checkedAt: NOW };
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce(JSON.stringify(record));
    await expect(ageRecordFile().read()).resolves.toEqual(record);
  });

  it.each([
    ['not JSON'],
    [JSON.stringify({ outcome: 'declined', checkedAt: NOW })],
    [JSON.stringify({ outcome: 'allowed' })],
    [JSON.stringify(null)],
  ])('ignores a record it can’t use: %s', async text => {
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce(text);
    await expect(ageRecordFile().read()).resolves.toBeNull();
  });

  it('removes the record when cleared', async () => {
    fs.exists.mockResolvedValueOnce(true);
    await ageRecordFile().clear();
    expect(fs.unlink).toHaveBeenCalledWith(
      expect.stringMatching(/\/device_only\/age_check\.json$/),
    );
  });
});
