import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text, TextInput, View } from 'react-native';
import OnboardingScreen, {
  HANDLE_CHECK_DELAY_MS,
} from '../src/screens/onboarding/OnboardingScreen';
import type { OnboardingController } from '../src/onboarding/OnboardingController';
import {
  type Fakes,
  makeController,
  makeFakes,
  serviceError,
  status,
} from '../test_support/onboardingFakes';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// Words that must never reach the user (bingle_ux_rn#89): "account" and "recovery phrase" instead.
const CRYPTO_TERMS =
  /\b(algo|algorand|wallet|crypto|keypair|blockchain|seed|mnemonic|address|passphrase)\b/i;

const allText = (renderer: ReactTestRenderer.ReactTestRenderer): string =>
  renderer.root
    .findAllByType(Text)
    .map(node => {
      const children = node.props.children;
      return (Array.isArray(children) ? children : [children])
        .map(part =>
          typeof part === 'string' || typeof part === 'number'
            ? String(part)
            : '',
        )
        .join('');
    })
    .join('\n');

const has = (renderer: ReactTestRenderer.ReactTestRenderer, testID: string) =>
  renderer.root.findAll(node => node.props.testID === testID).length > 0;

const press = async (
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
) => {
  await ReactTestRenderer.act(async () => {
    renderer.root
      .find(node => node.props.testID === testID && node.props.onPress)
      .props.onPress();
  });
};

const type = async (
  renderer: ReactTestRenderer.ReactTestRenderer,
  testID: string,
  value: string,
) => {
  await ReactTestRenderer.act(async () => {
    renderer.root
      .find(node => node.type === TextInput && node.props.testID === testID)
      .props.onChangeText(value);
  });
};

// Unmounted after each test, so no timer or update outlives it.
const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

const render = async (fakes: Fakes) => {
  const controller = makeController(fakes);
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <OnboardingScreen controller={controller} />,
    );
  });
  mounted.push(renderer!);
  return { renderer: renderer!, controller };
};

// Every screen the flow visits, so each can be checked for crypto terms.
const visited: string[] = [];
const record = (renderer: ReactTestRenderer.ReactTestRenderer) => {
  visited.push(allText(renderer));
};

const act = (fn: () => Promise<void> | void) =>
  ReactTestRenderer.act(async () => {
    await fn();
  });

const toChooseHandle = async (
  renderer: ReactTestRenderer.ReactTestRenderer,
  handle = 'Fred',
) => {
  await press(renderer, 'onboarding-create');
  record(renderer);
  await type(renderer, 'onboarding-handle-input', handle);
};

describe('OnboardingScreen', () => {
  afterEach(async () => {
    await ReactTestRenderer.act(async () => {
      mounted.splice(0).forEach(renderer => renderer.unmount());
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  afterAll(() => {
    // Every state rendered below, checked once for crypto terms.
    expect(visited.length).toBeGreaterThan(10);
    visited.forEach(text => expect(text).not.toMatch(CRYPTO_TERMS));
  });

  it('hides the step indicator before Choose handle, then shows the step', async () => {
    const { renderer } = await render(makeFakes({ platform: 'ios' }));
    expect(has(renderer, 'onboarding-step')).toBe(false);

    await toChooseHandle(renderer);
    const step = renderer.root.findByProps({ testID: 'onboarding-step' });
    expect(step.props.accessibilityLabel).toBe('Step 1 of 3');
    expect(step.props.accessibilityValue).toEqual({ min: 0, max: 3, now: 1 });
    expect(step.findAllByType(View).length).toBeGreaterThanOrEqual(3);
  });

  it("shows no step indicator when the device can't be verified", async () => {
    const { renderer } = await render(makeFakes({ integrity: false }));
    expect(has(renderer, 'onboarding-step')).toBe(false);
  });

  it('shows Welcome on iOS with no price, and Create and Restore', async () => {
    const { renderer } = await render(makeFakes({ platform: 'ios' }));
    record(renderer);
    expect(has(renderer, 'onboarding-welcome')).toBe(true);
    expect(has(renderer, 'onboarding-create')).toBe(true);
    expect(has(renderer, 'onboarding-restore')).toBe(true);
    expect(allText(renderer)).not.toMatch(/price|£|\$|€|free/i);
  });

  it('says up front on Android that joining costs a one-time price, or is free with an invite', async () => {
    const { renderer } = await render(makeFakes({ platform: 'android' }));
    record(renderer);
    expect(allText(renderer)).toContain(
      'one-time price, or is free with an invite',
    );
  });

  it('shows "Free during beta" on Android in beta mode', async () => {
    const { renderer } = await render(
      makeFakes({ platform: 'android', modes: { android: 'beta' } }),
    );
    expect(allText(renderer)).toContain('Free during beta');
  });

  it('shows restore first when a store install has no account', async () => {
    const { renderer } = await render(makeFakes({ storeInstall: true }));
    record(renderer);
    expect(has(renderer, 'onboarding-restore-first')).toBe(true);
    expect(allText(renderer)).toContain('Welcome back');
    await press(renderer, 'onboarding-restore');
    record(renderer);
    expect(has(renderer, 'onboarding-restore-page')).toBe(true);
  });

  it('goes back to restore first, saying why, when a store install refuses a recovery phrase', async () => {
    const fakes = makeFakes({ storeInstall: true });
    fakes.restore.registered.mockResolvedValueOnce(false);
    const { renderer } = await render(fakes);
    await press(renderer, 'onboarding-restore');
    await type(
      renderer,
      'onboarding-restore-input',
      Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(' '),
    );
    await press(renderer, 'onboarding-restore-submit');
    record(renderer);
    expect(has(renderer, 'onboarding-restore-first')).toBe(true);
    expect(has(renderer, 'onboarding-notice')).toBe(true);
    expect(allText(renderer)).toContain(
      'No account uses that recovery phrase on this network. Check the words, or create a new account.',
    );
    expect(fakes.restore.restore).not.toHaveBeenCalled();
  });

  it('shows the integrity failure state with Restore (the Simulator)', async () => {
    const { renderer } = await render(makeFakes({ integrity: false }));
    record(renderer);
    expect(has(renderer, 'onboarding-integrity-failure')).toBe(true);
    expect(has(renderer, 'onboarding-paywall')).toBe(false);
    await press(renderer, 'onboarding-restore');
    expect(has(renderer, 'onboarding-restore-page')).toBe(true);
  });

  it('offers only restore when the build cannot create accounts', async () => {
    const fakes = makeFakes();
    fakes.account.available.mockReturnValue(false);
    const { renderer } = await render(fakes);
    record(renderer);
    expect(has(renderer, 'onboarding-unavailable')).toBe(true);
    expect(has(renderer, 'onboarding-restore')).toBe(true);
  });

  it('restores from the recovery phrase and shows why a phrase was refused', async () => {
    const fakes = makeFakes();
    const refused = new Error(
      'A recovery phrase has 25 words — you entered 2.',
    );
    refused.name = 'InvalidPassphrase';
    fakes.restore.restore.mockRejectedValueOnce(refused);
    const { renderer } = await render(fakes);
    await press(renderer, 'onboarding-restore');
    await type(renderer, 'onboarding-restore-input', 'two words');
    await press(renderer, 'onboarding-restore-submit');
    record(renderer);
    expect(allText(renderer)).toContain('you entered 2');
    await press(renderer, 'onboarding-restore-submit');
    expect(fakes.onRestored).toHaveBeenCalled();
  });

  it('checks handle availability live, after a pause in typing', async () => {
    jest.useFakeTimers();
    const fakes = makeFakes();
    fakes.registrar.checkHandle.mockResolvedValueOnce({
      handle: 'fred',
      normalised: 'fred',
      available: false,
    });
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer, 'fred');
    expect(fakes.registrar.checkHandle).not.toHaveBeenCalled();
    await act(() => {
      jest.advanceTimersByTime(HANDLE_CHECK_DELAY_MS);
    });
    record(renderer);
    expect(fakes.registrar.checkHandle).toHaveBeenCalledWith(
      'fred',
      expect.any(String),
    );
    expect(allText(renderer)).toContain('That handle is taken.');
    const cont = renderer.root.find(
      node =>
        node.props.testID === 'onboarding-handle-continue' &&
        node.props.onPress,
    );
    expect(cont.props.disabled).toBe(true);
  });

  it('runs the iOS flow: Choose handle → Setting up → Back up, with skip allowed', async () => {
    const fakes = makeFakes({ platform: 'ios' });
    let settle: (value: unknown) => void = () => undefined;
    fakes.registrar.submitRegistration.mockReturnValueOnce(
      new Promise(resolve => {
        settle = resolve;
      }) as never,
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    record(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-setting-up')).toBe(true);
    expect(has(renderer, 'onboarding-invite')).toBe(false);
    await act(() => settle(status('registered')));
    record(renderer);
    expect(has(renderer, 'onboarding-backup')).toBe(true);
    expect(allText(renderer)).toContain('recovery phrase');
    expect(allText(renderer)).toContain('word25');
    expect(has(renderer, 'onboarding-backup-key-sync')).toBe(true);
    await press(renderer, 'onboarding-backup-skip');
    expect(fakes.onFinished).toHaveBeenCalled();
  });

  it('offers the iCloud Keychain choice on the backup and restore screens (bingle_ux_rn#141)', async () => {
    const fakes = makeFakes({ platform: 'ios' });
    const { renderer } = await render(fakes);
    await press(renderer, 'onboarding-restore');
    record(renderer);
    expect(has(renderer, 'onboarding-restore-key-sync')).toBe(true);
    await press(renderer, 'onboarding-restore-key-sync-device');
    await type(renderer, 'onboarding-restore-input', 'twenty five words');
    await press(renderer, 'onboarding-restore-submit');
    expect(fakes.keySync.choose).toHaveBeenCalledWith(false);
  });

  it('shows the backup step without the choice where there is none', async () => {
    const fakes = makeFakes({ platform: 'ios', keySync: false });
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    expect(has(renderer, 'onboarding-backup')).toBe(true);
    expect(has(renderer, 'onboarding-backup-key-sync')).toBe(false);
  });

  it('cannot skip the backup of a beta registration, and confirms words', async () => {
    const fakes = makeFakes({ beta: true });
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    expect(has(renderer, 'onboarding-backup')).toBe(true);
    expect(has(renderer, 'onboarding-backup-skip')).toBe(false);
    expect(has(renderer, 'onboarding-backup-mandatory')).toBe(true);
    await press(renderer, 'onboarding-backup-written');
    record(renderer);
    expect(has(renderer, 'onboarding-backup-skip')).toBe(false);
    await type(renderer, 'onboarding-backup-word-1', 'word1');
    await type(renderer, 'onboarding-backup-word-2', 'nope');
    await type(renderer, 'onboarding-backup-word-3', 'word3');
    await press(renderer, 'onboarding-backup-confirm-submit');
    record(renderer);
    expect(has(renderer, 'onboarding-backup-error')).toBe(true);
    await type(renderer, 'onboarding-backup-word-2', 'word2');
    await press(renderer, 'onboarding-backup-confirm-submit');
    expect(fakes.onFinished).toHaveBeenCalled();
  });

  it('offers an invite code on iOS when free places are taken, with no paywall', async () => {
    const fakes = makeFakes({ modes: { ios: 'free' } });
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-invite')).toBe(true);
    expect(allText(renderer)).toContain('Free places are taken');
    expect(has(renderer, 'onboarding-paywall')).toBe(false);
    expect(allText(renderer)).not.toMatch(/£|\$|€/);
  });

  it("shows the Android paywall with only the store's price string", async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall!.price.mockResolvedValue('1 234,50 kr');
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-paywall')).toBe(true);
    const text = allText(renderer);
    expect(text).toContain('for 1 234,50 kr');
    // No price of the app's own: no other currency or amount.
    expect(text.replace('1 234,50 kr', '')).not.toMatch(/[£$€¥]|\d+[.,]\d\d/);
  });

  it('says the store is unavailable rather than inventing a price', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall!.price.mockResolvedValue(null);
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    expect(has(renderer, 'onboarding-buy')).toBe(false);
    expect(allText(renderer)).toContain("The store isn't available right now.");
  });

  it('returns to the paywall when the store sheet is cancelled', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall!.purchase.mockResolvedValueOnce(
      'cancelled' as never,
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    await press(renderer, 'onboarding-buy');
    record(renderer);
    expect(allText(renderer)).toContain('The purchase was cancelled');
    expect(has(renderer, 'onboarding-buy')).toBe(true);
  });

  it('shows "Waiting for approval" for a pending purchase', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.platform.paywall!.purchase.mockResolvedValueOnce('pending' as never);
    fakes.platform.paywall!.awaitPending.mockReturnValueOnce(
      new Promise(() => undefined) as never,
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    await press(renderer, 'onboarding-buy');
    record(renderer);
    expect(has(renderer, 'onboarding-purchase-pending')).toBe(true);
    expect(allText(renderer)).toContain('Waiting for approval');
  });

  it('offers no corrections or suggestions on the handle and invite code (bingle_ux_rn#40)', async () => {
    const plainEntry = {
      autoCorrect: false,
      spellCheck: false,
      autoComplete: 'off',
      textContentType: 'none',
    };
    const { renderer } = await render(makeFakes({ platform: 'android' }));
    await toChooseHandle(renderer);
    expect(
      renderer.root.findByProps({ testID: 'onboarding-handle-input' }).props,
    ).toMatchObject(plainEntry);

    await press(renderer, 'onboarding-handle-continue');
    expect(
      renderer.root.findByProps({ testID: 'onboarding-invite-input' }).props,
    ).toMatchObject(plainEntry);
  });

  it('says free invites are unavailable on Android, keeping the paywall', async () => {
    const fakes = makeFakes({ platform: 'android' });
    fakes.registrar.checkInvite.mockRejectedValueOnce(
      serviceError('capReached', 409),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    await type(renderer, 'onboarding-invite-input', 'BNGL-7KQ4-M2X6');
    await press(renderer, 'onboarding-invite-submit');
    record(renderer);
    expect(allText(renderer)).toContain(
      "Free invites aren't available right now.",
    );
    expect(has(renderer, 'onboarding-buy')).toBe(true);
  });

  it('asks for another handle after losing a race, with no extra cost', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockResolvedValueOnce(
      status('handle_lost'),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-handle-lost')).toBe(true);
    expect(allText(renderer)).toContain("there's no extra cost");
    expect(has(renderer, 'onboarding-back')).toBe(false);
  });

  it('shows the network error state, and resumes on Try again', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('network', 0, true),
    );
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('network', 0, true),
    );
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('network', 0, true),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-network-error')).toBe(true);
    expect(allText(renderer)).toContain('Your progress is saved');
    await press(renderer, 'onboarding-retry');
    expect(has(renderer, 'onboarding-backup')).toBe(true);
  });

  it('sends an install that already registered to restore', async () => {
    const fakes = makeFakes();
    fakes.registrar.createRegistration.mockRejectedValueOnce(
      serviceError('alreadyClaimed', 409),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-already-registered')).toBe(true);
    expect(has(renderer, 'onboarding-restore')).toBe(true);
  });

  it('offers Try again after a registration that did not commit', async () => {
    const fakes = makeFakes();
    fakes.registrar.submitRegistration.mockRejectedValueOnce(
      serviceError('submissionRejected', 502),
    );
    const { renderer } = await render(fakes);
    await toChooseHandle(renderer);
    await press(renderer, 'onboarding-handle-continue');
    record(renderer);
    expect(has(renderer, 'onboarding-failed')).toBe(true);
    await press(renderer, 'onboarding-start-again');
    expect(has(renderer, 'onboarding-choose-handle')).toBe(true);
  });

  it('starts the controller once on mount', async () => {
    const fakes = makeFakes();
    const controller = makeController(fakes);
    const start = jest.spyOn(controller as OnboardingController, 'start');
    await act(() => {
      mounted.push(
        ReactTestRenderer.create(<OnboardingScreen controller={controller} />),
      );
    });
    expect(start).toHaveBeenCalledTimes(1);
  });
});
