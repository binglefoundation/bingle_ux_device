// Where the user is in setting up an account (issue bingle_ux_rn#130), for the step indicator. The steps are
// the screens of the flow, so the indicator can't disagree with it.
import type { OnboardingState } from './OnboardingController';

export interface OnboardingStep {
  readonly current: number;
  readonly total: number;
}

type Screen = OnboardingState['screen'];

const STEPS: Record<'ios' | 'android', readonly Screen[]> = {
  ios: ['chooseHandle', 'settingUp', 'backup'],
  android: ['chooseHandle', 'invite', 'settingUp', 'backup'],
};

// Pauses in the flow, which stay on the step they interrupted.
const PAUSES: readonly Screen[] = [
  'loading',
  'networkError',
  'purchasePending',
];

// The step for `screen`, given the step before it. Null hides the indicator, on screens outside
// the sequence.
export const onboardingStep = (
  screen: Screen,
  platform: 'ios' | 'android' | null,
  previous: OnboardingStep | null,
): OnboardingStep | null => {
  if (platform === null) {
    return null;
  }
  if (PAUSES.includes(screen)) {
    return previous;
  }
  // iOS shows the invite screen only when free places run out, in place of going on from Choose
  // handle, so it isn't a step of its own.
  const position =
    platform === 'ios' && screen === 'invite' ? 'chooseHandle' : screen;
  const index = STEPS[platform].indexOf(position);
  return index < 0
    ? null
    : { current: index + 1, total: STEPS[platform].length };
};
