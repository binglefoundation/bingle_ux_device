/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { BingleJsi } from 'react-native-bingle-jsi';
import App from '../App';
import ActivationScreen from '../src/screens/ActivationScreen';
import { client } from '../src/api/client';

// SafeAreaProvider renders nothing until it measures layout, which never happens
// under the test renderer, so stub it (and its hooks) to a passthrough.
jest.mock('react-native-safe-area-context', () => {
  const actualReact = require('react');
  return {
    SafeAreaProvider: ({ children }: any) => actualReact.createElement(actualReact.Fragment, null, children),
    SafeAreaView: ({ children }: any) => actualReact.createElement(actualReact.Fragment, null, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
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
