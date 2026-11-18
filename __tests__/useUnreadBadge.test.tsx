/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState, DeviceEventEmitter } from 'react-native';
import { client, READ_STATE_CHANGED_EVENT } from '../src/api/client';
import { useUnreadBadge } from '../src/hooks/useUnreadBadge';

const Probe = ({ active }: { active: boolean }) => {
  useUnreadBadge(active);
  return null;
};

const setBadgeCount = jest.fn();
let appStateHandler: (state: string) => void = () => {};

beforeEach(() => {
  jest.clearAllMocks();
  const reactNative: any = require('react-native');
  reactNative.NativeModules.BingleApns = { setBadgeCount };
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type: string, handler: any) => {
      appStateHandler = handler;
      return { remove: jest.fn() } as any;
    });
});

afterEach(() => {
  jest.restoreAllMocks();
  const reactNative: any = require('react-native');
  delete reactNative.NativeModules.BingleApns;
});

const render = async (active: boolean) => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={active} />);
  });
  return renderer!;
};

const settle = () => ReactTestRenderer.act(async () => {});

test('sets the badge to the unread total once active', async () => {
  jest.spyOn(client, 'getUnreadTotal').mockResolvedValue(4);

  await render(true);

  expect(setBadgeCount).toHaveBeenCalledWith(4);
});

test.each([
  'bingle:onMessage',
  'bingle:onMailboxChecked',
  READ_STATE_CHANGED_EVENT,
])('recounts after %s', async event => {
  const total = jest.spyOn(client, 'getUnreadTotal').mockResolvedValue(2);
  await render(true);
  total.mockResolvedValue(0);

  DeviceEventEmitter.emit(event);
  await settle();

  expect(setBadgeCount).toHaveBeenLastCalledWith(0);
});

test('recounts when the app comes to the foreground or goes to the background', async () => {
  const total = jest.spyOn(client, 'getUnreadTotal').mockResolvedValue(1);
  await render(true);

  total.mockResolvedValue(3);
  appStateHandler('background');
  await settle();
  expect(setBadgeCount).toHaveBeenLastCalledWith(3);

  total.mockResolvedValue(0);
  appStateHandler('active');
  await settle();
  expect(setBadgeCount).toHaveBeenLastCalledWith(0);

  appStateHandler('inactive');
  await settle();
  expect(total).toHaveBeenCalledTimes(3);
});

test('applies only the latest count when recounts overlap', async () => {
  const resolvers: Array<(n: number) => void> = [];
  jest
    .spyOn(client, 'getUnreadTotal')
    .mockImplementation(() => new Promise(resolve => resolvers.push(resolve)));
  await render(true);
  DeviceEventEmitter.emit('bingle:onMessage');

  await ReactTestRenderer.act(async () => {
    resolvers[1](5);
    resolvers[0](9);
  });

  expect(setBadgeCount).toHaveBeenCalledTimes(1);
  expect(setBadgeCount).toHaveBeenCalledWith(5);
});

test('does nothing before the account is active or without the native method', async () => {
  const total = jest.spyOn(client, 'getUnreadTotal').mockResolvedValue(4);
  await render(false);

  const reactNative: any = require('react-native');
  reactNative.NativeModules.BingleApns = {};
  await render(true);

  expect(total).not.toHaveBeenCalled();
  expect(setBadgeCount).not.toHaveBeenCalled();
});
