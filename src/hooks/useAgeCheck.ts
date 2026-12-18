// The age check at launch (#54), for a flavour that sets `age_restrictions`.
// `enabled` is null until the build config is loaded, and the check stays
// pending until then. With age restrictions off, nothing is asked.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type AgeCheckDeps,
  type AgeOutcome,
  ageRecordFile,
  nativeAgeRange,
  runAgeCheck,
} from '../api/ageAssurance';

export type AgeCheckStatus = 'pending' | AgeOutcome;

const defaultDeps = (): AgeCheckDeps => ({
  native: nativeAgeRange(),
  store: ageRecordFile(),
  now: () => Date.now(),
});

export const useAgeCheck = (
  enabled: boolean | null,
  makeDeps: () => AgeCheckDeps = defaultDeps,
): { status: AgeCheckStatus; checkAgain: () => void } => {
  const [status, setStatus] = useState<AgeCheckStatus>('pending');
  const depsRef = useRef<AgeCheckDeps | null>(null);
  const deps = (): AgeCheckDeps => {
    depsRef.current ??= makeDeps();
    return depsRef.current;
  };
  // Counts checks, so a slow one can't overwrite the result of a later one.
  const runRef = useRef(0);

  const run = useCallback(
    async (ask: boolean) => {
      const thisRun = ++runRef.current;
      setStatus('pending');
      const outcome = await runAgeCheck(deps(), ask);
      if (thisRun === runRef.current) {
        setStatus(outcome);
      }
    },
    // deps() reads a ref, set once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (enabled === null) {
      return;
    }
    if (!enabled) {
      setStatus('notRequired');
      return;
    }
    run(false);
  }, [enabled, run]);

  const checkAgain = useCallback(() => {
    run(true);
  }, [run]);

  return { status, checkAgain };
};
