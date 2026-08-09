/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { useNudgeTap } from '../src/hooks/useNudgeTap';
import { client } from '../src/api/client';

// Probe component: renders the hook's state and exposes its dismiss so the test
// can drive both the tap and the clear side.
let latestDismiss: () => void = () => {};
const Probe = ({ active }: { active: boolean }) => {
  const { checkingForMessages, dismissCheckingForMessages } =
    useNudgeTap(active);
  latestDismiss = dismissCheckingForMessages;
  return <Text>{checkingForMessages ? 'CHECKING' : 'IDLE'}</Text>;
};

const textValues = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map(node => node.props.children);

// Wire NativeModules.BingleApns + capture the bingle:nudgeTap listener the hook
// attaches, so tests can fire a tap by hand.
const installApnsMock = () => {
  const reactNative: any = require('react-native');
  reactNative.NativeModules.BingleApns = reactNative.NativeModules
    .BingleApns ?? { requestPermission: jest.fn() };
  const remove = jest.fn();
  const listeners = new Map<string, (event?: unknown) => void>();
  const addListenerSpy = jest
    .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
    .mockImplementation((...args: unknown[]) => {
      listeners.set(args[0] as string, args[1] as (event?: unknown) => void);
      return { remove };
    });
  return { listeners, remove, addListenerSpy };
};

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  const reactNative: any = require('react-native');
  delete reactNative.NativeModules.BingleApns;
});

test('raises the affordance and drives the existing session on a nudge tap', async () => {
  const { listeners } = installApnsMock();
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });

  // Idle until a tap arrives.
  expect(textValues(renderer!)).toContain('IDLE');
  const onNudge = listeners.get('bingle:nudgeTap');
  expect(onNudge).toBeDefined();

  // The tap shows the affordance and reuses the existing session to sync.
  await ReactTestRenderer.act(async () => {
    onNudge!();
  });
  expect(textValues(renderer!)).toContain('CHECKING');
  expect(foregroundSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
});

test('stays up until dismissed — it does not auto-clear on a timer', async () => {
  const { listeners } = installApnsMock();
  jest.spyOn(client, 'foregrounding').mockResolvedValue(undefined);
  jest.useFakeTimers();

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });

  await ReactTestRenderer.act(async () => {
    listeners.get('bingle:nudgeTap')!();
  });
  expect(textValues(renderer!)).toContain('CHECKING');

  // Time passing must not clear it — only a dismiss (new message / banner tap).
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(60000);
  });
  expect(textValues(renderer!)).toContain('CHECKING');

  // Dismiss clears it.
  await ReactTestRenderer.act(async () => {
    latestDismiss();
  });
  expect(textValues(renderer!)).toContain('IDLE');

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
});

test('does not subscribe until the account is ACTIVE', async () => {
  const { addListenerSpy } = installApnsMock();

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={false} />);
  });

  expect(addListenerSpy).not.toHaveBeenCalled();
  expect(textValues(renderer!)).toContain('IDLE');

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
});

test('removes the native listener on unmount', async () => {
  const { remove } = installApnsMock();

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
  expect(remove).toHaveBeenCalledTimes(1);
});
