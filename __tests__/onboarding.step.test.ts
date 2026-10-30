import { onboardingStep } from '../src/onboarding/onboardingStep';
import type { OnboardingState } from '../src/onboarding/OnboardingController';
import {
  ADDRESS,
  makeController,
  makeFakes,
  offline,
  REGISTRATION_ID,
} from '../test_support/onboardingFakes';

type Screen = OnboardingState['screen'];

describe('onboardingStep', () => {
  it.each<[Screen, number]>([
    ['chooseHandle', 1],
    ['settingUp', 2],
    ['backup', 3],
  ])('puts %s at step %i of 3 on iOS', (screen, current) => {
    expect(onboardingStep(screen, 'ios', null)).toEqual({ current, total: 3 });
  });

  it.each<[Screen, number]>([
    ['chooseHandle', 1],
    ['invite', 2],
    ['settingUp', 3],
    ['backup', 4],
  ])('puts %s at step %i of 4 on Android', (screen, current) => {
    expect(onboardingStep(screen, 'android', null)).toEqual({
      current,
      total: 4,
    });
  });

  it('keeps the invite screen on Choose handle on iOS, where it is not a step', () => {
    expect(onboardingStep('invite', 'ios', null)).toEqual({
      current: 1,
      total: 3,
    });
  });

  it.each<Screen>([
    'welcome',
    'restoreFirst',
    'restore',
    'unavailable',
    'integrityFailure',
    'failed',
    'done',
  ])('hides the indicator on %s', screen => {
    const previous = { current: 2, total: 3 };
    expect(onboardingStep(screen, 'ios', previous)).toBeNull();
  });

  it.each<Screen>(['loading', 'networkError', 'purchasePending'])(
    'stays on the interrupted step on %s',
    screen => {
      const previous = { current: 2, total: 4 };
      expect(onboardingStep(screen, 'android', previous)).toBe(previous);
      expect(onboardingStep(screen, 'android', null)).toBeNull();
    },
  );

  it('hides the indicator with no platform', () => {
    expect(onboardingStep('chooseHandle', null, null)).toBeNull();
  });
});

describe('OnboardingController.getStep', () => {
  it('follows the iOS flow', async () => {
    const fakes = makeFakes();
    const controller = makeController(fakes);
    expect(controller.getStep()).toBeNull();
    await controller.start();
    expect(controller.getStep()).toBeNull();
    await controller.createAccount();
    expect(controller.getStep()).toEqual({ current: 1, total: 3 });
    controller.editHandle('Fred');
    await controller.submitHandle();
    expect(controller.getState().screen).toBe('backup');
    expect(controller.getStep()).toEqual({ current: 3, total: 3 });
  });

  it('counts the invite step on Android', async () => {
    const fakes = makeFakes({
      platform: 'android',
      modes: { android: 'beta' },
    });
    const controller = makeController(fakes);
    await controller.start();
    await controller.createAccount();
    controller.editHandle('Fred');
    await controller.submitHandle();
    expect(controller.getState().screen).toBe('invite');
    expect(controller.getStep()).toEqual({ current: 2, total: 4 });
  });

  it('keeps the interrupted step through the network error state', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValue(offline());
    const controller = makeController(fakes);
    await controller.start();
    await controller.createAccount();
    controller.editHandle('Fred');
    await controller.submitHandle();
    expect(controller.getState().screen).toBe('networkError');
    expect(controller.getStep()).toEqual({ current: 2, total: 3 });
  });

  it('shows the right step for a registration resumed after a relaunch', async () => {
    const fakes = makeFakes({
      address: ADDRESS,
      progress: {
        address: ADDRESS,
        handle: 'Fred',
        beta: true,
        registrationId: REGISTRATION_ID,
        signedTransactions: ['signed-1'],
      },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState().screen).toBe('backup');
    expect(controller.getStep()).toEqual({ current: 3, total: 3 });
  });
});
