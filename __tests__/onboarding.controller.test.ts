import { IntegrityError } from '../src/onboarding/ports';
import {
  ADDRESS,
  NEW_ADDRESS,
  PHRASE,
  REGISTRATION_ID,
  group,
  makeController,
  makeFakes,
  offline,
  serviceError,
  status,
} from '../test_support/onboardingFakes';
import type { OnboardingController } from '../src/onboarding/OnboardingController';

// Starts the flow and moves to Choose handle with `handle` typed.
const toChooseHandle = async (
  controller: OnboardingController,
  handle = 'Fred',
) => {
  await controller.start();
  await controller.createAccount();
  controller.editHandle(handle);
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe('OnboardingController start', () => {
  it('offers only restore when the native core cannot create accounts', async () => {
    const fakes = makeFakes();
    fakes.account.available.mockReturnValue(false);
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState()).toEqual({ screen: 'unavailable' });
  });

  it('offers only restore without a platform (Android before bingle_ux_rn#93) or a service', async () => {
    const noPlatform = makeController(makeFakes(), { platform: null });
    await noPlatform.start();
    expect(noPlatform.getState().screen).toBe('unavailable');
    const noService = makeController(makeFakes(), { registrar: null });
    await noService.start();
    expect(noService.getState().screen).toBe('unavailable');
  });

  it('shows the integrity failure state, with restore, when the device cannot be verified', async () => {
    const fakes = makeFakes({ integrity: false });
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState()).toEqual({ screen: 'integrityFailure' });
    expect(fakes.registrar.config).not.toHaveBeenCalled();
    controller.openRestore();
    expect(controller.getState().screen).toBe('restore');
    controller.cancelRestore();
    expect(controller.getState().screen).toBe('integrityFailure');
  });

  it('shows restore first on a store install with no account', async () => {
    const controller = makeController(makeFakes({ storeInstall: true }));
    await controller.start();
    expect(controller.getState()).toEqual({ screen: 'restoreFirst' });
  });

  it('shows Welcome on a store install that already has an account', async () => {
    const controller = makeController(
      makeFakes({ storeInstall: true, address: ADDRESS }),
    );
    await controller.start();
    expect(controller.getState().screen).toBe('welcome');
  });

  it('shows Welcome with the platform mode read from the service', async () => {
    const fakes = makeFakes({
      platform: 'android',
      modes: { android: 'beta' },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState()).toEqual({
      screen: 'welcome',
      platform: 'android',
      mode: 'beta',
    });
  });

  it('shows the network error state when the config is unreachable, and retries', async () => {
    const fakes = makeFakes();
    fakes.registrar.config.mockRejectedValue(offline());
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState().screen).toBe('networkError');
    expect(fakes.registrar.config).toHaveBeenCalledTimes(3);
    fakes.registrar.config.mockResolvedValue({
      ios_mode: 'paid',
      android_mode: 'paid',
    });
    await controller.retry();
    expect(controller.getState().screen).toBe('welcome');
  });
});

describe('OnboardingController on iOS', () => {
  it('registers: hold, evidence, co-signed group, then backup', async () => {
    const fakes = makeFakes();
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.checkHandle('Fred');
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      check: 'available',
    });
    expect(fakes.registrar.checkHandle).toHaveBeenCalledWith('Fred', ADDRESS);

    await controller.submitHandle();
    expect(fakes.registrar.holdHandle).toHaveBeenCalledWith('Fred', ADDRESS);
    expect(fakes.platform.evidence).toHaveBeenCalledWith({
      address: ADDRESS,
      handle: 'Fred',
    });
    expect(fakes.registrar.createRegistration).toHaveBeenCalledWith({
      address: ADDRESS,
      handle: 'Fred',
      platform: 'ios',
      evidence: { evidence: 'ios' },
    });
    expect(fakes.account.signRegistration).toHaveBeenCalledWith(
      group(),
      'Fred',
    );
    expect(fakes.registrar.submitRegistration).toHaveBeenCalledWith(
      REGISTRATION_ID,
      ['signed-1', 'signed-3', 'signed-4', 'signed-5'],
    );
    expect(controller.getState()).toMatchObject({
      screen: 'backup',
      words: PHRASE.split(' '),
      mandatory: false,
      stage: 'show',
      confirmIndexes: [0, 1, 2],
    });
    expect(fakes.progress.saved).toMatchObject({ registered: true });
  });

  it('never offers the invite step or a price in paid mode', async () => {
    const fakes = makeFakes({ modes: { ios: 'paid' } });
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState().screen).toBe('backup');
    expect(fakes.registrar.checkInvite).not.toHaveBeenCalled();
  });

  it('offers an invite code when free places are taken (capReached in free mode)', async () => {
    const fakes = makeFakes({ modes: { ios: 'free' } });
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      platform: 'ios',
      reason: 'capReached',
      paywall: false,
      price: null,
      error: null,
    });

    controller.editInvite('bngl 7kq4 m2x6');
    await controller.submitInvite();
    expect(fakes.registrar.checkInvite).toHaveBeenCalledWith(
      'bngl 7kq4 m2x6',
      'ios',
    );
    expect(fakes.registrar.createRegistration).toHaveBeenLastCalledWith(
      expect.objectContaining({ invite_code: 'bngl 7kq4 m2x6' }),
    );
    expect(controller.getState().screen).toBe('backup');
  });

  it('says free invites are unavailable when an invite meets the cap too', async () => {
    const fakes = makeFakes({ modes: { ios: 'free' } });
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    fakes.registrar.checkInvite.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    controller.editInvite('BNGL-7KQ4-M2X6');
    await controller.submitInvite();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      error: 'capReached',
    });
  });

  it('makes backup mandatory for a TestFlight (sandbox) install', async () => {
    const fakes = makeFakes({ beta: true });
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'backup',
      mandatory: true,
    });
    await controller.skipBackup();
    expect(controller.getState().screen).toBe('backup');
    expect(fakes.onFinished).not.toHaveBeenCalled();
  });

  it('makes backup mandatory in beta mode', async () => {
    const controller = makeController(makeFakes({ modes: { ios: 'beta' } }));
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({ mandatory: true });
  });

  it('shows the integrity failure state when the evidence fails integrity', async () => {
    const fakes = makeFakes();
    fakes.platform.evidence.mockRejectedValueOnce(new IntegrityError());
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState().screen).toBe('integrityFailure');
    expect(fakes.registrar.createRegistration).not.toHaveBeenCalled();
  });

  it('sends an install that already registered to restore', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('alreadyClaimed', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toEqual({
      screen: 'failed',
      reason: 'alreadyRegistered',
    });
  });
});

describe('OnboardingController handle checks', () => {
  it('marks a taken handle and blocks it on Continue', async () => {
    const fakes = makeFakes();
    fakes.registrar.checkHandle.mockResolvedValueOnce({
      handle: 'fred',
      normalised: 'fred',
      available: false,
    });
    const controller = makeController(fakes);
    await toChooseHandle(controller, 'fred');
    await controller.checkHandle('fred');
    expect(controller.getState()).toMatchObject({ check: 'unavailable' });
  });

  it('ignores a check answer for a handle that has since changed', async () => {
    const fakes = makeFakes();
    const controller = makeController(fakes);
    await toChooseHandle(controller, 'fre');
    let answer: (value: unknown) => void = () => undefined;
    fakes.registrar.checkHandle.mockReturnValueOnce(
      new Promise(resolve => {
        answer = resolve;
      }) as never,
    );
    const checking = controller.checkHandle('fre');
    controller.editHandle('fred');
    answer({ handle: 'fre', normalised: 'fre', available: false });
    await checking;
    expect(controller.getState()).toMatchObject({
      handle: 'fred',
      check: 'idle',
    });
  });

  it('rejects a handle over 64 characters without asking the service', async () => {
    const fakes = makeFakes();
    const controller = makeController(fakes);
    await toChooseHandle(controller, 'x'.repeat(65));
    expect(controller.getState()).toMatchObject({ check: 'invalid' });
    await controller.checkHandle('x'.repeat(65));
    expect(fakes.registrar.checkHandle).not.toHaveBeenCalled();
  });

  it('says the handle is taken when the hold is refused', async () => {
    const fakes = makeFakes();
    fakes.registrar.holdHandle.mockRejectedValueOnce(
      serviceError('handleUnavailable', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      error: 'taken',
      check: 'unavailable',
      busy: false,
    });
    expect(fakes.registrar.createRegistration).not.toHaveBeenCalled();
  });

  it('returns to Choose handle when the handle is taken at registration', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('handleUnavailable', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      handle: 'Fred',
      error: 'taken',
    });
  });
});

describe('OnboardingController network errors and resume', () => {
  it('retries automatically, then shows the network error state and resumes on retry', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValue(offline());
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(fakes.registrar.createRegistration).toHaveBeenCalledTimes(3);
    expect(controller.getState().screen).toBe('networkError');
    expect(fakes.progress.saved).toMatchObject({
      address: ADDRESS,
      handle: 'Fred',
    });

    fakes.registrar.createRegistration.mockResolvedValue(group());
    await controller.retry();
    expect(controller.getState().screen).toBe('backup');
  });

  it('resumes after a relaunch by resending the same signed transactions', async () => {
    const fakes = makeFakes({
      address: ADDRESS,
      progress: {
        address: ADDRESS,
        handle: 'Fred',
        beta: false,
        registrationId: REGISTRATION_ID,
        signedTransactions: ['s1', 's3', 's4', 's5'],
      },
    });
    fakes.registrar.getRegistration.mockResolvedValueOnce(status('built'));
    const controller = makeController(fakes);
    await controller.start();
    expect(fakes.registrar.submitRegistration).toHaveBeenCalledWith(
      REGISTRATION_ID,
      ['s1', 's3', 's4', 's5'],
    );
    expect(fakes.platform.evidence).not.toHaveBeenCalled();
    expect(controller.getState().screen).toBe('backup');
  });

  it('polls a submitted registration until it settles', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockResolvedValueOnce(
      status('submitted'),
    );
    fakes.registrar.getRegistration
      .mockResolvedValueOnce(status('submitted'))
      .mockResolvedValueOnce(status('registered'));
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(fakes.registrar.getRegistration).toHaveBeenCalledTimes(2);
    expect(fakes.sleep).toHaveBeenCalledWith(3000);
    expect(controller.getState().screen).toBe('backup');
  });

  it('follows the status when the chain was unavailable at submission', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockRejectedValueOnce(
      serviceError('chainUnavailable', 503),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(fakes.registrar.getRegistration).toHaveBeenCalledWith(
      REGISTRATION_ID,
    );
    expect(controller.getState().screen).toBe('backup');
  });

  it('starts again from Choose handle after a rejected group', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockRejectedValueOnce(
      serviceError('submissionRejected', 502),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toEqual({
      screen: 'failed',
      reason: 'refused',
    });
    expect(fakes.progress.saved?.registrationId).toBeUndefined();
    await controller.startAgain();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      handle: 'Fred',
    });
  });

  it('goes to backup after a relaunch when the registration landed while offline', async () => {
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
    expect(fakes.registrar.getRegistration).toHaveBeenCalledWith(
      REGISTRATION_ID,
    );
    expect(fakes.registrar.submitRegistration).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      screen: 'backup',
      mandatory: true,
    });
  });

  it('discards progress for an account that is not on the device, and starts at Welcome (bingle_ux_rn#134)', async () => {
    const fakes = makeFakes({
      address: NEW_ADDRESS,
      progress: {
        address: ADDRESS,
        handle: 'Fred',
        beta: false,
        registrationId: REGISTRATION_ID,
        signedTransactions: ['s1'],
      },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(fakes.progress.clear).toHaveBeenCalled();
    expect(fakes.progress.saved).toBeNull();
    expect(fakes.registrar.getRegistration).not.toHaveBeenCalled();
    expect(fakes.registrar.submitRegistration).not.toHaveBeenCalled();
    expect(controller.getState().screen).toBe('welcome');
  });

  it('discards progress when the device has no account, and shows restore first on a store install', async () => {
    const fakes = makeFakes({
      storeInstall: true,
      progress: { address: ADDRESS, handle: 'Fred', beta: false },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(fakes.progress.saved).toBeNull();
    expect(controller.getState()).toEqual({ screen: 'restoreFirst' });
  });

  it('keeps progress for the current account and returns to Choose handle', async () => {
    const fakes = makeFakes({
      address: ADDRESS,
      progress: { address: ADDRESS, handle: 'Fred', beta: false },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(fakes.progress.clear).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      handle: 'Fred',
    });
  });

  it('shows the network error state when the account cannot be read for saved progress', async () => {
    const fakes = makeFakes({
      address: ADDRESS,
      progress: { address: ADDRESS, handle: 'Fred', beta: false },
    });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    fakes.account.currentAddress.mockRejectedValueOnce(new Error('unknown'));
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState().screen).toBe('networkError');
    expect(fakes.progress.saved).not.toBeNull();
    await controller.retry();
    expect(controller.getState().screen).toBe('chooseHandle');
  });

  it('resumes the backup step when registration finished but backup did not', async () => {
    const fakes = makeFakes({
      progress: {
        address: ADDRESS,
        handle: 'Fred',
        beta: true,
        registered: true,
      },
    });
    const controller = makeController(fakes);
    await controller.start();
    expect(controller.getState()).toMatchObject({
      screen: 'backup',
      mandatory: true,
    });
    expect(fakes.registrar.config).not.toHaveBeenCalled();
  });
});

describe('OnboardingController handle clash recovery', () => {
  it('moves to a fresh account with a new handle, at no cost', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockResolvedValueOnce(
      status('handle_lost'),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      error: 'lost',
      recovering: true,
      handle: '',
    });

    controller.editHandle('Fred2');
    await controller.submitHandle();
    expect(fakes.registrar.createRecovery).toHaveBeenCalledWith(
      REGISTRATION_ID,
      'Fred2',
      NEW_ADDRESS,
    );
    expect(fakes.registrar.submitRecovery).toHaveBeenCalledWith(
      REGISTRATION_ID,
      [
        'recovery-signed-1',
        'recovery-signed-3',
        'recovery-signed-4',
        'recovery-signed-5',
      ],
    );
    expect(fakes.account.signRecovery).toHaveBeenCalledWith(group(), 'Fred2');
    expect(fakes.account.completeRecovery).toHaveBeenCalled();
    expect(fakes.platform.evidence).toHaveBeenCalledTimes(1);
    expect(controller.getState().screen).toBe('backup');
  });

  it('returns to the lost handle when the recovery group is rejected', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockResolvedValueOnce(
      status('handle_lost'),
    );
    fakes.registrar.submitRecovery.mockRejectedValueOnce(
      serviceError('submissionRejected', 502),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    controller.editHandle('Fred2');
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'chooseHandle',
      error: 'lost',
      recovering: true,
    });
    expect(fakes.account.completeRecovery).not.toHaveBeenCalled();
  });
});

describe('OnboardingController on Android', () => {
  it('shows the paywall with the store price in paid mode, and registers after purchase', async () => {
    const fakes = makeFakes({
      platform: 'android',
      modes: { android: 'paid' },
    });
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      paywall: true,
      price: '£4.99',
    });
    await controller.buy();
    expect(fakes.platform.paywall?.purchase).toHaveBeenCalledWith(ADDRESS);
    expect(fakes.registrar.createRegistration).toHaveBeenCalledWith(
      expect.objectContaining({ platform: 'android' }),
    );
    expect(controller.getState().screen).toBe('backup');
  });

  it('returns to the paywall when the store sheet is cancelled, with the handle still held', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall?.purchase.mockResolvedValueOnce(
      'cancelled' as never,
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    await controller.buy();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      paywall: true,
      error: 'cancelled',
    });
    expect(fakes.registrar.createRegistration).not.toHaveBeenCalled();
    expect(fakes.registrar.holdHandle).toHaveBeenCalledTimes(1);
  });

  it('waits for a pending purchase, then registers', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall?.purchase.mockResolvedValueOnce('pending' as never);
    const states: string[] = [];
    const controller = makeController(fakes);
    controller.subscribe(() => states.push(controller.getState().screen));
    await toChooseHandle(controller);
    await controller.submitHandle();
    await controller.buy();
    expect(states).toContain('purchasePending');
    expect(fakes.platform.paywall?.awaitPending).toHaveBeenCalledWith(ADDRESS);
    expect(controller.getState().screen).toBe('backup');
  });

  it('shows "Free during beta" with no paywall in beta mode', async () => {
    const fakes = makeFakes({
      platform: 'android',
      modes: { android: 'beta' },
    });
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      mode: 'beta',
      paywall: false,
      price: null,
    });
    expect(fakes.platform.paywall?.price).not.toHaveBeenCalled();
  });

  it('pre-fills the invite code from the install referrer', async () => {
    const controller = makeController(
      makeFakes({ platform: 'android', referrer: 'BNGL-7KQ4-M2X6' }),
    );
    await toChooseHandle(controller);
    await controller.submitHandle();
    expect(controller.getState()).toMatchObject({ code: 'BNGL-7KQ4-M2X6' });
  });

  it('keeps the paywall when free invites are unavailable', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.registrar.checkInvite.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    controller.editInvite('BNGL-7KQ4-M2X6');
    await controller.submitInvite();
    expect(controller.getState()).toMatchObject({
      screen: 'invite',
      error: 'capReached',
      paywall: true,
    });
  });

  it('reports an invalid or used invite code', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.registrar.checkInvite
      .mockRejectedValueOnce(serviceError('inviteInvalid', 400))
      .mockRejectedValueOnce(serviceError('inviteUnavailable', 409));
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    controller.editInvite('nope');
    await controller.submitInvite();
    expect(controller.getState()).toMatchObject({ error: 'invalid' });
    controller.editInvite('BNGL-7KQ4-M2X6');
    await controller.submitInvite();
    expect(controller.getState()).toMatchObject({ error: 'unavailable' });
  });
});

describe('OnboardingController backup and restore', () => {
  const toBackup = async (beta = false) => {
    const fakes = makeFakes({ beta });
    const controller = makeController(fakes);
    await toChooseHandle(controller);
    await controller.submitHandle();
    return { fakes, controller };
  };

  it('confirms the chosen words before finishing', async () => {
    const { fakes, controller } = await toBackup(true);
    controller.confirmWritten();
    expect(controller.getState()).toMatchObject({ stage: 'confirm' });
    await controller.confirmBackup(['word1', 'wrong', 'word3']);
    expect(controller.getState()).toMatchObject({ error: true });
    expect(fakes.onFinished).not.toHaveBeenCalled();
    await controller.confirmBackup([' Word1 ', 'word2', 'word3']);
    expect(controller.getState().screen).toBe('done');
    expect(fakes.onFinished).toHaveBeenCalled();
    expect(fakes.progress.saved).toBeNull();
  });

  it('allows skipping the backup outside beta', async () => {
    const { fakes, controller } = await toBackup(false);
    await controller.skipBackup();
    expect(fakes.onFinished).toHaveBeenCalled();
  });

  it('offers iCloud Keychain sync on the backup step, preselected, and applies it with the backup', async () => {
    const { fakes, controller } = await toBackup(true);
    expect(controller.getState()).toMatchObject({ keySync: true });
    controller.confirmWritten();
    await controller.confirmBackup(['word1', 'word2', 'word3']);
    expect(fakes.keySync.markBackedUp).toHaveBeenCalled();
    expect(fakes.keySync.choose).toHaveBeenCalledWith(true);
    expect(fakes.onFinished).toHaveBeenCalled();
  });

  it('keeps the key on this device when the user chooses so, even when skipping the backup', async () => {
    const { fakes, controller } = await toBackup(false);
    controller.setKeySync(false);
    expect(controller.getState()).toMatchObject({ keySync: false });
    await controller.skipBackup();
    expect(fakes.keySync.choose).toHaveBeenCalledWith(false);
    expect(fakes.keySync.markBackedUp).not.toHaveBeenCalled();
    expect(fakes.onFinished).toHaveBeenCalled();
  });

  it('finishes when the choice cannot be recorded, so the app asks again at launch', async () => {
    const { fakes, controller } = await toBackup(false);
    fakes.keySync.choose.mockRejectedValueOnce(new Error('keychain'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await controller.skipBackup();
    expect(fakes.onFinished).toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('offers no choice where the phrase stays in the state file', async () => {
    const fakes = makeFakes({ keySync: false, storeInstall: true });
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    expect(controller.getState()).toMatchObject({ keySync: null });
    controller.setKeySync(true);
    expect(controller.getState()).toMatchObject({ keySync: null });
    await controller.restore(PHRASE);
    expect(fakes.keySync.choose).not.toHaveBeenCalled();
    expect(fakes.onRestored).toHaveBeenCalled();
  });

  it('applies the restore screen choice once the account is restored', async () => {
    const fakes = makeFakes({ storeInstall: true });
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    controller.setKeySync(false);
    await controller.restore(PHRASE);
    expect(fakes.keySync.choose).toHaveBeenCalledWith(false);
    expect(fakes.onRestored).toHaveBeenCalled();
  });

  it('records no choice when the restore fails', async () => {
    const fakes = makeFakes({ storeInstall: true });
    fakes.restore.restore.mockRejectedValueOnce(new Error('offline'));
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(controller.getState()).toMatchObject({
      screen: 'restore',
      keySync: true,
    });
    expect(fakes.keySync.choose).not.toHaveBeenCalled();
  });

  it('goes back to Welcome when the user keeps their synced key instead of creating an account (bingle_ux_rn#179)', async () => {
    const fakes = makeFakes();
    const kept = new Error('The synced account key was kept');
    kept.name = 'ReplaceCancelled';
    fakes.account.createAccount.mockRejectedValueOnce(kept);
    const controller = makeController(fakes);
    await controller.start();
    const welcome = controller.getState();
    expect(welcome.screen).toBe('welcome');
    await controller.createAccount();
    expect(controller.getState()).toEqual(welcome);
  });

  it('stays on the restore screen when the user keeps their synced key (bingle_ux_rn#179)', async () => {
    const fakes = makeFakes({ storeInstall: true });
    const kept = new Error('The synced account key was kept');
    kept.name = 'ReplaceCancelled';
    fakes.restore.restore.mockRejectedValueOnce(kept);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(controller.getState()).toEqual({
      screen: 'restore',
      busy: false,
      error: null,
      keySync: true,
    });
    expect(fakes.onRestored).not.toHaveBeenCalled();
    expect(fakes.keySync.choose).not.toHaveBeenCalled();
  });

  it('restores an existing account and clears any progress', async () => {
    const fakes = makeFakes({
      storeInstall: true,
      progress: null,
    });
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.registered).toHaveBeenCalledWith(PHRASE);
    expect(fakes.restore.restore).toHaveBeenCalledWith(PHRASE);
    expect(fakes.progress.clear).toHaveBeenCalled();
    expect(fakes.onRestored).toHaveBeenCalled();
  });

  it('refuses, on a store install, a phrase whose account is not registered on this network', async () => {
    const fakes = makeFakes({ storeInstall: true });
    fakes.restore.registered.mockResolvedValueOnce(false);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.restore).not.toHaveBeenCalled();
    expect(fakes.onRestored).not.toHaveBeenCalled();
    expect(fakes.progress.clear).toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      screen: 'restoreFirst',
      notice: 'unregisteredPhrase',
    });
    // "Create an account" makes a new account rather than using the refused one.
    await controller.createAccount();
    expect(fakes.account.createAccount).toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({ screen: 'chooseHandle' });
  });

  it("goes back to Welcome, keeping the device's account, when a store install refuses a phrase", async () => {
    const fakes = makeFakes({ storeInstall: true, address: ADDRESS });
    fakes.restore.registered.mockResolvedValueOnce(false);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.restore).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      screen: 'welcome',
      notice: 'unregisteredPhrase',
    });
    expect(await fakes.account.currentAddress()).toBe(ADDRESS);
  });

  it('clears the notice once the user moves on', async () => {
    const fakes = makeFakes({ storeInstall: true });
    fakes.restore.registered.mockResolvedValueOnce(false);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    controller.openRestore();
    controller.cancelRestore();
    expect(controller.getState()).toMatchObject({
      screen: 'restoreFirst',
      notice: 'unregisteredPhrase',
    });
    await controller.start();
    expect(controller.getState()).toEqual({ screen: 'restoreFirst' });
  });

  it('shows why a store install could not check a malformed phrase, saving nothing', async () => {
    const fakes = makeFakes({ storeInstall: true });
    const refused = new Error(
      'That recovery phrase is not valid — check the words and their order.',
    );
    refused.name = 'InvalidPassphrase';
    fakes.restore.registered.mockRejectedValueOnce(refused);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.restore).not.toHaveBeenCalled();
    expect(controller.getState()).toEqual({
      screen: 'restore',
      busy: false,
      error:
        'That recovery phrase is not valid — check the words and their order.',
      keySync: true,
    });
  });

  it('asks a store install to check its connection when the phrase cannot be checked', async () => {
    const fakes = makeFakes({ storeInstall: true });
    fakes.restore.registered.mockRejectedValueOnce(new Error('NoBlockchain'));
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.restore).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({
      screen: 'restore',
      error:
        'Your account could not be restored. Check your connection and try again.',
    });
  });

  it('carries on from Welcome, in a development build, when the restored account is not registered yet', async () => {
    const fakes = makeFakes({ storeInstall: false });
    fakes.restore.registered.mockResolvedValue(false);
    fakes.restore.restore.mockImplementationOnce(async () => {
      fakes.account.currentAddress.mockResolvedValue(ADDRESS);
    });
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore(PHRASE);
    expect(fakes.restore.registered).not.toHaveBeenCalled();
    expect(fakes.restore.restore).toHaveBeenCalledWith(PHRASE);
    expect(controller.getState().screen).toBe('welcome');
    await controller.createAccount();
    expect(fakes.account.createAccount).not.toHaveBeenCalled();
    expect(controller.getState()).toMatchObject({ screen: 'chooseHandle' });
  });

  it('shows why a recovery phrase was refused', async () => {
    const fakes = makeFakes();
    const refused = new Error(
      'A recovery phrase has 25 words — you entered 3.',
    );
    refused.name = 'InvalidPassphrase';
    fakes.restore.restore.mockRejectedValueOnce(refused);
    const controller = makeController(fakes);
    await controller.start();
    controller.openRestore();
    await controller.restore('one two three');
    expect(controller.getState()).toEqual({
      screen: 'restore',
      busy: false,
      error: 'A recovery phrase has 25 words — you entered 3.',
      keySync: true,
    });
    controller.cancelRestore();
    expect(controller.getState().screen).toBe('welcome');
  });
});
