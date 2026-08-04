/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import { useNudgeTap } from '../src/hooks/useNudgeTap';
import { client } from '../src/api/client';

// Probe component: renders the hook's boolean so the test can observe it.
const Probe = ({ active }: { active: boolean }) => {
  const checking = useNudgeTap(active);
  return <Text>{checking ? 'CHECKING' : 'IDLE'}</Text>;
};

const textValues = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map(node => node.props.children);

// Wire NativeModules.BingleApns + capture the bingle:nudgeTap listener the hook
// attaches, so tests can fire a tap by hand.
const installApnsMock = () => {
  const reactNative: any = require('react-native');
  reactNative.NativeModules.BingleApns =
    reactNative.NativeModules.BingleApns ?? { requestPermission: jest.fn() };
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

test('shows the indicator and drives the existing session on a nudge tap', async () => {
  const { listeners } = installApnsMock();
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);
  jest.useFakeTimers();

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

  // It is transient: clears itself once the window elapses.
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(4000);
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
