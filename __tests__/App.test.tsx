/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState, DeviceEventEmitter, Text } from 'react-native';
import { BingleJsi } from 'react-native-bingle-jsi';
import App from '../App';
import ActivationScreen from '../src/screens/ActivationScreen';
import BlockchainErrorScreen from '../src/screens/BlockchainErrorScreen';
import { client } from '../src/api/client';
import * as terms from '../src/api/terms';
import * as buildConfig from '../src/api/applicationBuildConfig';
import TermsScreen from '../src/screens/TermsScreen';
import { BLOCKCHAIN_RETRY_INTERVAL } from '../src/constants';
import OnboardingScreen from '../src/screens/onboarding/OnboardingScreen';
import { progressFile } from '../src/onboarding/progressFile';

// SafeAreaProvider renders nothing until it measures layout, which never happens
// under the test renderer, so stub it (and its hooks) to a passthrough.
jest.mock('react-native-safe-area-context', () => {
  const actualReact = require('react');
  return {
    SafeAreaProvider: ({ children }: any) =>
      actualReact.createElement(actualReact.Fragment, null, children),
    SafeAreaView: ({ children }: any) =>
      actualReact.createElement(actualReact.Fragment, null, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

// The real native-stack navigator pulls react-navigation internals that need a
// fuller safe-area-context than we stub here. Bypass it: render the initial
// screen directly so the ACTIVE branch mounts without those internals.
jest.mock('@react-navigation/native', () => ({
  NavigationContainer: ({ children }: any) => children,
}));
jest.mock('@react-navigation/native-stack', () => {
  const actualReact = require('react');
  return {
    createNativeStackNavigator: () => ({
      Navigator: ({ children }: any) => {
        const first = actualReact.Children.toArray(children)[0] as any;
        return actualReact.createElement(first.props.component, {
          navigation: { navigate: () => {}, goBack: () => {} },
          route: { params: {} },
        });
      },
      Screen: () => null,
    }),
  };
});

// APNs registration isn't under test here, and without the native module it
// logs an error on every ACTIVE render.
const mockUsePushRegistration = jest.fn();
jest.mock('../src/hooks/usePushRegistration', () => ({
  usePushRegistration: (active: boolean) => mockUsePushRegistration(active),
}));

// The Terms of Use gate (issue bingle_ux_rn#35) reads acceptance from disk; default to
// already accepted so the other tests reach the screens they exercise.
jest.mock('../src/api/terms', () => ({
  termsAcceptanceRequired: jest.fn(),
  saveTermsAcceptance: jest.fn(),
}));

// Stub the conversation list to a recognisable, dependency-free component so the
// ACTIVE branch renders deterministically under the test renderer. It keeps
// the account context it last saw, so a test can call its callbacks.
const mockLastAccount: { current: any } = { current: null };
jest.mock('../src/screens/ConversationListScreen', () => {
  const actualReact = require('react');
  const { Text: RNText } = require('react-native');
  const { useAccount } = require('../src/context/AccountContext');
  const ConversationListStub = () => {
    mockLastAccount.current = useAccount();
    return actualReact.createElement(RNText, null, 'CONVO_LIST');
  };
  return { __esModule: true, default: ConversationListStub };
});

// Onboarding progress (bingle_ux_rn#89) lives on disk; none unless a test says otherwise.
jest.mock('../src/onboarding/progressFile', () => {
  const store = {
    read: jest.fn(async () => null),
    write: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
  };
  return { progressFile: () => store };
});

const flush = async () => {
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const textValues = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
  testRenderer.root.findAllByType(Text).map(node => node.props.children);

// The bundled build config, as a development (self-funded) build has it.
const developmentBuildConfig = (
  over: Partial<buildConfig.ApplicationBuildConfig> = {},
): buildConfig.ApplicationBuildConfig => ({
  fundingMode: 'selfFunded',
  notifyGatewayUrl: null,
  pushRegistration: false,
  env: 'sandbox',
  notifyPolicy: 'DefaultOn',
  storeAndForwardPolicy: 'DefaultOff',
  storeAndForwardControl: 'show',
  storeAndForwardPollIntervalSecs: null,
  contentFilterPolicy: 'DefaultOn',
  reportingPolicy: 'DefaultOn',
  reportHandle: null,
  eulaPolicy: 'DefaultOn',
  localBlockPolicy: 'DefaultOn',
  globalBlockPolicy: 'DefaultOn',
  communityGuidelinesUrl: null,
  iosBundleId: null,
  registrarUrl: null,
  buildNumber: null,
  ipFamily: 'auto',
  ipFamilyControl: 'hide',
  ipv6TriangleTest: false,
  bestIpFamily: null,
  ageRestrictions: false,
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .spyOn(buildConfig, 'loadApplicationBuildConfig')
    .mockResolvedValue(developmentBuildConfig());
  (terms.termsAcceptanceRequired as jest.Mock).mockResolvedValue(false);
  (terms.saveTermsAcceptance as jest.Mock).mockResolvedValue(undefined);
});

// The react-native jest preset mocks AppState.currentState as a function, so
// override it with a plain value per test and put the original back afterwards.
const originalCurrentState = Object.getOwnPropertyDescriptor(
  AppState,
  'currentState',
);
const setAppState = (state: string) => {
  Object.defineProperty(AppState, 'currentState', {
    configurable: true,
    get: () => state,
  });
};

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  if (originalCurrentState) {
    Object.defineProperty(AppState, 'currentState', originalCurrentState);
  }
});

test('calls BingleJsi.start when keypair status is ACTIVE', async () => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });

  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });

  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });

  expect(startSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

test('starts BingleJsi when the activation screen reports activation', async () => {
  // First-run flow: the keypair is FUNDED, so App shows the ActivationScreen and
  // must NOT have started the engine yet. When registration later drives the
  // keypair ACTIVE, ActivationScreen calls onActivated and App must start it.
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'FUNDED',
    requiredAlgo: 1.5,
    address: 'TEST_ADDRESS',
  });
  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });

  const activationScreen = testRenderer!.root.findByType(ActivationScreen);
  // At FUNDED the engine must not have started.
  expect(startSpy).not.toHaveBeenCalled();

  // Capture the handler before it fires: onActivated flips isActivated, which
  // unmounts ActivationScreen and would make the fiber's props unreadable.
  const onActivated = activationScreen.props.onActivated;

  // Simulate ActivationScreen signalling that the keypair is now ACTIVE.
  await ReactTestRenderer.act(async () => {
    await onActivated();
  });

  expect(startSpy).toHaveBeenCalledTimes(1);

  // Idempotent: an overlapping status poll firing onActivated again must not
  // start the engine a second time.
  await ReactTestRenderer.act(async () => {
    await onActivated();
  });
  expect(startSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

test('an ACTIVE session ignores a transient blockchain-error blip', async () => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });
  jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();

  // The active session is showing the conversation list.
  expect(textValues(testRenderer!)).toContain('CONVO_LIST');

  // A mid-session blip emits the blockchain-error event.
  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:blockchainError');
  });
  await flush();

  // It must not blank the app out to the blockchain-error screen.
  expect(testRenderer!.root.findAllByType(BlockchainErrorScreen)).toHaveLength(
    0,
  );
  expect(textValues(testRenderer!)).toContain('CONVO_LIST');

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

test('forwards app background/foreground transitions to the engine once started', async () => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });
  jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);
  const backgroundSpy = jest
    .spyOn(client, 'backgrounding')
    .mockResolvedValue(undefined);

  // Capture every AppState listener (App's, and its hooks', such as bingle_ux_rn#211's) so
  // we can drive transitions by hand.
  const appStateHandlers: ((state: string) => void)[] = [];
  const appStateHandler = (state: string) =>
    appStateHandlers.forEach(handler => handler(state));
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, cb) => {
    appStateHandlers.push(cb as (state: string) => void);
    return { remove: jest.fn() } as any;
  });

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();

  // Engine is ACTIVE/started, so lifecycle edges are forwarded. Discount the
  // cold-launch foregrounding (covered by its own test) and count edges only.
  foregroundSpy.mockClear();
  await ReactTestRenderer.act(async () => {
    appStateHandler('background');
  });
  expect(backgroundSpy).toHaveBeenCalledTimes(1);
  expect(foregroundSpy).not.toHaveBeenCalled();

  await ReactTestRenderer.act(async () => {
    appStateHandler('active');
  });
  expect(foregroundSpy).toHaveBeenCalledTimes(1);

  // The transient 'inactive' edge (app-switcher peek) must not fire either hook.
  await ReactTestRenderer.act(async () => {
    appStateHandler('inactive');
  });
  expect(backgroundSpy).toHaveBeenCalledTimes(1);
  expect(foregroundSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

const coldLaunch = async (appState: 'active' | 'background') => {
  setAppState(appState);
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });
  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();
  return { testRenderer: testRenderer!, startSpy, foregroundSpy };
};

test('cold launch while active foregrounds the engine once it has started', async () => {
  // No AppState change arrives on a cold launch, so without this the Mailbox
  // would never be drained or polled (issue bingle_ux_rn#74).
  const { testRenderer, startSpy, foregroundSpy } = await coldLaunch('active');

  expect(startSpy).toHaveBeenCalledTimes(1);
  expect(foregroundSpy).toHaveBeenCalledTimes(1);
  expect(startSpy.mock.invocationCallOrder[0]).toBeLessThan(
    foregroundSpy.mock.invocationCallOrder[0],
  );

  ReactTestRenderer.act(() => {
    testRenderer.unmount();
  });
});

test('engine start while not active leaves foregrounding to the resume edge', async () => {
  const { testRenderer, startSpy, foregroundSpy } =
    await coldLaunch('background');

  expect(startSpy).toHaveBeenCalledTimes(1);
  expect(foregroundSpy).not.toHaveBeenCalled();

  ReactTestRenderer.act(() => {
    testRenderer.unmount();
  });
});

test('first-run activation foregrounds the engine after starting it', async () => {
  setAppState('active');
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'FUNDED',
    requiredAlgo: 1.5,
    address: 'TEST_ADDRESS',
  });
  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();
  expect(foregroundSpy).not.toHaveBeenCalled();

  const activation = testRenderer!.root.findByType(ActivationScreen);
  await ReactTestRenderer.act(async () => {
    await activation.props.onActivated();
  });

  expect(startSpy).toHaveBeenCalledTimes(1);
  expect(foregroundSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

// Uses fake timers; kept last so its timer/act state can't leak into the
// real-timer tests above (async `act` relies on a real setImmediate).
test('recovers from the spinner: keeps re-checking activation until status resolves', async () => {
  // First check never settles, so the app stays on the initial spinner. The
  // bounded retry must fire so a later successful check leaves the spinner.
  const statusSpy = jest
    .spyOn(client, 'getKeypairStatus')
    .mockReturnValueOnce(new Promise(() => {}) as any)
    .mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 1,
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);

  // Keep setImmediate real: a faked one is retained by React's scheduling and
  // never fires after useRealTimers, hanging every later test in this file.
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });

  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();

  // Still stuck on the spinner: the first status check never resolved.
  expect(statusSpy).toHaveBeenCalledTimes(1);
  expect(startSpy).not.toHaveBeenCalled();

  // The retry interval fires and this time the status resolves to ACTIVE.
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(BLOCKCHAIN_RETRY_INTERVAL);
  });
  await flush();

  expect(statusSpy.mock.calls.length).toBeGreaterThan(1);
  expect(startSpy).toHaveBeenCalledTimes(1);
  expect(textValues(testRenderer!)).toContain('CONVO_LIST');

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

test("passes the build's funding mode to the activation screen (issue bingle_ux_rn#106)", async () => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'None',
    requiredAlgo: 1.5,
  });
  for (const fundingMode of ['prepaid', 'selfFunded'] as const) {
    jest
      .spyOn(buildConfig, 'loadApplicationBuildConfig')
      .mockResolvedValue(developmentBuildConfig({ fundingMode }));
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    expect(
      testRenderer!.root.findByType(ActivationScreen).props.fundingMode,
    ).toBe(fundingMode);
    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });
  }
});

// Delete my account (issue bingle_ux_rn#45): the app forgets the account, clears its
// onboarding progress and returns to first run.
test('returns to first run after the account is deleted', async () => {
  const status = jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });
  jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
  let testRenderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });
  await flush();
  expect(textValues(testRenderer!)).toContain('CONVO_LIST');
  expect(mockLastAccount.current.myHandle).toBe('alice');

  status.mockResolvedValue({ status: 'None' } as any);
  await ReactTestRenderer.act(async () => {
    await mockLastAccount.current.onAccountDeleted();
  });
  await flush();

  expect(textValues(testRenderer!)).not.toContain('CONVO_LIST');
  expect(testRenderer!.root.findAllByType(ActivationScreen)).toHaveLength(1);
  expect(progressFile().clear).toHaveBeenCalled();

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});

describe('app-store onboarding (issue bingle_ux_rn#89)', () => {
  const renderApp = async () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();
    return testRenderer!;
  };

  test('replaces activation in a prepaid build with a registration service', async () => {
    jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    jest.spyOn(buildConfig, 'loadApplicationBuildConfig').mockResolvedValue(
      developmentBuildConfig({
        fundingMode: 'prepaid',
        registrarUrl: 'https://registrar.example/staging',
      }),
    );
    const testRenderer = await renderApp();
    expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(1);
    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(0);
    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('keeps the activation screen without a registration service, or when self-funded', async () => {
    jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    for (const over of [
      { fundingMode: 'prepaid' as const, registrarUrl: null },
      {
        fundingMode: 'selfFunded' as const,
        registrarUrl: 'https://registrar.example/staging',
      },
    ]) {
      jest
        .spyOn(buildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(developmentBuildConfig(over));
      const testRenderer = await renderApp();
      expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(0);
      expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(1);
      ReactTestRenderer.act(() => {
        testRenderer.unmount();
      });
    }
  });

  test('stays in onboarding when the registration landed while the app was offline', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
    jest.spyOn(buildConfig, 'loadApplicationBuildConfig').mockResolvedValue(
      developmentBuildConfig({
        fundingMode: 'prepaid',
        registrarUrl: 'https://registrar.example/staging',
      }),
    );
    // Submitted, but the app never saw the service's answer.
    (progressFile().read as jest.Mock).mockResolvedValueOnce({
      address: 'TEST_ADDRESS',
      handle: 'alice',
      beta: true,
      registrationId: 'registration-1',
      signedTransactions: ['signed'],
    });
    const testRenderer = await renderApp();
    expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(1);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');
    expect(mockUsePushRegistration).not.toHaveBeenCalledWith(true);
    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('ignores onboarding progress for another account (bingle_ux_rn#134)', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
    jest.spyOn(buildConfig, 'loadApplicationBuildConfig').mockResolvedValue(
      developmentBuildConfig({
        fundingMode: 'prepaid',
        registrarUrl: 'https://registrar.example/staging',
      }),
    );
    (progressFile().read as jest.Mock).mockResolvedValueOnce({
      address: 'OTHER_ADDRESS',
      handle: 'bob',
      beta: true,
      registrationId: 'registration-1',
      signedTransactions: ['signed'],
    });
    const testRenderer = await renderApp();
    expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(0);
    expect(textValues(testRenderer)).toContain('CONVO_LIST');
    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('resumes the backup step before the inbox when registration finished without it', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
    jest.spyOn(buildConfig, 'loadApplicationBuildConfig').mockResolvedValue(
      developmentBuildConfig({
        fundingMode: 'prepaid',
        registrarUrl: 'https://registrar.example/staging',
      }),
    );
    (progressFile().read as jest.Mock).mockResolvedValueOnce({
      address: 'TEST_ADDRESS',
      handle: 'alice',
      beta: true,
      registered: true,
    });
    const testRenderer = await renderApp();
    expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(1);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');
    // The notification prompt waits, so it doesn't cover the recovery phrase.
    expect(mockUsePushRegistration).not.toHaveBeenCalledWith(true);
    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });
});

describe('Terms of Use gate (issue bingle_ux_rn#35)', () => {
  const firstRun = () =>
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'FUNDED',
      requiredAlgo: 1.5,
      address: 'TEST_ADDRESS',
    });

  test('blocks the app until the terms are accepted', async () => {
    firstRun();
    (terms.termsAcceptanceRequired as jest.Mock).mockResolvedValue(true);

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();

    expect(testRenderer!.root.findAllByType(TermsScreen)).toHaveLength(1);
    expect(testRenderer!.root.findAllByType(ActivationScreen)).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      await testRenderer!.root
        .findByProps({ testID: 'terms-agree-button' })
        .props.onPress();
    });
    await flush();

    expect(terms.saveTermsAcceptance).toHaveBeenCalledTimes(1);
    expect(testRenderer!.root.findAllByType(TermsScreen)).toHaveLength(0);
    expect(testRenderer!.root.findAllByType(ActivationScreen)).toHaveLength(1);

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });
  });

  test('shows the terms when the acceptance check fails', async () => {
    firstRun();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    (terms.termsAcceptanceRequired as jest.Mock).mockRejectedValue(
      new Error('io'),
    );

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();

    expect(testRenderer!.root.findAllByType(TermsScreen)).toHaveLength(1);

    ReactTestRenderer.act(() => {
      testRenderer!.unmount();
    });
  });
});

// Key storage (issue bingle_ux_rn#141): the iCloud Keychain choice at launch, and a key an
// earlier install left in the Keychain.
describe('key storage', () => {
  const keyStorage = (
    over: Partial<{
      device_only: boolean;
      sync_choice_pending: boolean;
      stored_address: string | null;
    }> = {},
  ) => ({
    backend: 'keychain' as const,
    device_only: true,
    sync_choice_pending: false,
    phrase_backed_up: false,
    reinstall_detected: false,
    stored_address: null,
    install_count: 2,
    last_install_at: null,
    ...over,
  });

  const render = async () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();
    return testRenderer!;
  };

  test('asks for the iCloud Keychain choice before the inbox while none is recorded', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest
      .spyOn(client, 'keyStorageStatus')
      .mockResolvedValue(keyStorage({ sync_choice_pending: true }));
    const setKeySync = jest
      .spyOn(client, 'setKeySync')
      .mockResolvedValue(undefined);

    const testRenderer = await render();
    expect(
      testRenderer.root.findAllByProps({ testID: 'key-sync-screen' }),
    ).not.toHaveLength(0);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    // Preselected to sync; the user keeps it on this device.
    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'key-sync-screen-choice-device' })
        .props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await testRenderer.root
        .findByProps({ testID: 'key-sync-screen-continue' })
        .props.onPress();
    });
    await flush();

    expect(setKeySync).toHaveBeenCalledWith(false);
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('goes straight to the inbox once the choice is recorded', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest.spyOn(client, 'keyStorageStatus').mockResolvedValue(keyStorage());

    const testRenderer = await render();
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('offers a key an earlier install left, and continues with it', async () => {
    const status = jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    jest
      .spyOn(client, 'keyStorageStatus')
      .mockResolvedValue(
        keyStorage({ stored_address: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }),
      );
    const restore = jest
      .spyOn(client, 'restoreStoredKey')
      .mockImplementation(async () => {
        status.mockResolvedValue({
          status: 'ACTIVE',
          address: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
          handle: 'alice',
        });
      });

    const testRenderer = await render();
    expect(
      testRenderer.root.findByProps({ testID: 'stored-key-address' }).props
        .children,
    ).toBe('ABCDEF…UVWXYZ');
    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      await testRenderer.root
        .findByProps({ testID: 'stored-key-continue' })
        .props.onPress();
    });
    await flush();

    expect(restore).toHaveBeenCalled();
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('keeps the stored key screen until the restored account opens', async () => {
    const status = jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    jest
      .spyOn(client, 'keyStorageStatus')
      .mockResolvedValue(
        keyStorage({ stored_address: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' }),
      );
    let resolveStatus: (value: {
      status: 'ACTIVE';
      address: string;
      handle: string;
    }) => void = () => {};
    jest.spyOn(client, 'restoreStoredKey').mockImplementation(async () => {
      status.mockReturnValue(
        new Promise(resolve => {
          resolveStatus = resolve;
        }),
      );
    });

    const testRenderer = await render();
    ReactTestRenderer.act(() => {
      testRenderer.root
        .findByProps({ testID: 'stored-key-continue' })
        .props.onPress();
    });
    await flush();

    // The status check is still in flight: no onboarding or activation screen in between.
    expect(testRenderer.root.findAllByType(OnboardingScreen)).toHaveLength(0);
    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(0);
    expect(
      testRenderer.root.findAllByProps({ testID: 'stored-key-continue' }),
    ).not.toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      resolveStatus({
        status: 'ACTIVE',
        address: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        handle: 'alice',
      });
    });
    await flush();
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('goes on to first run when the user picks another account over a device-only key', async () => {
    jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    jest
      .spyOn(client, 'keyStorageStatus')
      .mockResolvedValue(keyStorage({ stored_address: 'STORED_ADDRESS' }));

    const testRenderer = await render();
    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'stored-key-use-another' })
        .props.onPress();
    });
    await flush();

    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(1);

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('goes on to first run from a synced key too: replacing it asks later (bingle_ux_rn#179)', async () => {
    jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValue({ status: 'None' });
    jest.spyOn(client, 'keyStorageStatus').mockResolvedValue(
      keyStorage({
        stored_address: 'STORED_ADDRESS',
        device_only: false,
      }),
    );

    const testRenderer = await render();
    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'stored-key-use-another' })
        .props.onPress();
    });
    await flush();
    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(1);

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });
});

// The sealed state file (issue bingle_ux_rn#142): a launch while the device was locked, and
// a state file restored from a backup.
describe('sealed state file', () => {
  const render = async () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();
    return testRenderer!;
  };

  const active = () =>
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });

  test('waits on the spinner while the state file is locked, without asking for an account', async () => {
    const status = active();
    jest.spyOn(client, 'stateFileStatus').mockResolvedValue('locked');
    const protectedData = require('../src/api/protectedData');
    jest
      .spyOn(protectedData, 'isProtectedDataAvailable')
      .mockResolvedValue(false);
    const reload = jest.spyOn(client, 'reloadState');

    const testRenderer = await render();

    expect(status).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(testRenderer.root.findAllByType(ActivationScreen)).toHaveLength(0);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('loads a locked state file again once the device is unlocked', async () => {
    active();
    const fileStatus = jest
      .spyOn(client, 'stateFileStatus')
      .mockResolvedValueOnce('locked')
      .mockResolvedValue('sealed');
    const reload = jest
      .spyOn(client, 'reloadState')
      .mockResolvedValue(undefined);

    const testRenderer = await render();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(fileStatus).toHaveBeenCalledTimes(2);
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('asks for the recovery phrase to open a restored state file, then goes on', async () => {
    active();
    const fileStatus = jest
      .spyOn(client, 'stateFileStatus')
      .mockResolvedValue('recovery_phrase_required');
    const open = jest
      .spyOn(client, 'openStateWithRecoveryPhrase')
      .mockImplementation(async () => {
        fileStatus.mockResolvedValue('sealed');
      });

    const testRenderer = await render();
    expect(
      testRenderer.root.findAllByProps({ testID: 'restored-state-screen' }),
    ).not.toHaveLength(0);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'restored-state-input' })
        .props.onChangeText('the phrase');
    });
    await ReactTestRenderer.act(async () => {
      await testRenderer.root
        .findByProps({ testID: 'restored-state-open' })
        .props.onPress();
    });
    await flush();

    expect(open).toHaveBeenCalledWith('the phrase');
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });
});

describe('age restrictions (#54)', () => {
  const { NativeModules } = require('react-native');

  const render = async () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(<App />);
    });
    await flush();
    return testRenderer!;
  };

  const ageRange = (
    required: boolean,
    ranges: Array<{
      lowerBound: number | null;
      upperBound: number | null;
      communicationLimits?: boolean;
    }>,
  ) => {
    const requestAgeRange = jest.fn();
    for (const range of ranges) {
      requestAgeRange.mockResolvedValueOnce({ kind: 'shared', ...range });
    }
    NativeModules.BingleAgeRange = {
      requirements: jest.fn(async () => ({ available: true, required })),
      requestAgeRange,
    };
    return requestAgeRange;
  };

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      address: 'TEST_ADDRESS',
      handle: 'alice',
    });
    jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);
    jest
      .spyOn(buildConfig, 'loadApplicationBuildConfig')
      .mockResolvedValue(developmentBuildConfig({ ageRestrictions: true }));
  });

  afterEach(() => {
    delete NativeModules.BingleAgeRange;
  });

  test('stops a user under 13, and goes on once Check again reads 13 or over', async () => {
    const requestAgeRange = ageRange(true, [
      { lowerBound: null, upperBound: 12 },
      { lowerBound: 13, upperBound: 15 },
    ]);

    const testRenderer = await render();
    expect(
      testRenderer.root.findAllByProps({ testID: 'age-check-under13' }),
    ).not.toHaveLength(0);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'age-check-again' })
        .props.onPress();
    });
    await flush();

    expect(requestAgeRange).toHaveBeenCalledTimes(2);
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('stops a minor with Communication Limits on, and goes on once they are off (#56)', async () => {
    const requestAgeRange = ageRange(true, [
      { lowerBound: 13, upperBound: 15, communicationLimits: true },
      { lowerBound: 13, upperBound: 15, communicationLimits: false },
    ]);

    const testRenderer = await render();
    expect(
      testRenderer.root.findAllByProps({
        testID: 'age-check-communicationLimits',
      }),
    ).not.toHaveLength(0);
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    await ReactTestRenderer.act(async () => {
      testRenderer.root
        .findByProps({ testID: 'age-check-again' })
        .props.onPress();
    });
    await flush();

    expect(requestAgeRange).toHaveBeenCalledTimes(2);
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('asks nothing where the region has no requirements', async () => {
    const requestAgeRange = ageRange(false, []);

    const testRenderer = await render();

    expect(requestAgeRange).not.toHaveBeenCalled();
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('stops the app when the age range requirements can’t be read', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const requestAgeRange = ageRange(true, []);
    NativeModules.BingleAgeRange.requirements = jest.fn(async () => {
      throw new Error('no entitlement');
    });

    const testRenderer = await render();

    expect(
      testRenderer.root.findAllByProps({ testID: 'age-check-failed' }),
    ).not.toHaveLength(0);
    expect(requestAgeRange).not.toHaveBeenCalled();
    expect(textValues(testRenderer)).not.toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  test('asks nothing when the flavour has age restrictions off', async () => {
    jest
      .spyOn(buildConfig, 'loadApplicationBuildConfig')
      .mockResolvedValue(developmentBuildConfig());
    const requestAgeRange = ageRange(true, []);
    const requirements = NativeModules.BingleAgeRange.requirements;

    const testRenderer = await render();

    expect(requirements).not.toHaveBeenCalled();
    expect(requestAgeRange).not.toHaveBeenCalled();
    expect(textValues(testRenderer)).toContain('CONVO_LIST');

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });
});
