/**
 * @format
 */
// NetInfo's reachability request to Google is turned off (#69), and the setting is applied
// before the app subscribes, as configuring tears down earlier listeners.

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  NETINFO_CONFIGURATION,
  configureNetInfo,
} from '../src/hooks/netInfoConfig';
import { useNetworkChange } from '../src/hooks/useNetworkChange';

const Probe = () => {
  useNetworkChange(true);
  return null;
};

beforeEach(() => {
  jest.clearAllMocks();
  (NetInfo.addEventListener as jest.Mock).mockImplementation(() => jest.fn());
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation(() => ({ remove: jest.fn() }) as any);
});

afterEach(() => jest.restoreAllMocks());

it('turns off the reachability check', () => {
  expect(NETINFO_CONFIGURATION.reachabilityShouldRun()).toBe(false);
});

it('applies the configuration to NetInfo', () => {
  configureNetInfo(NetInfo);
  expect(NetInfo.configure).toHaveBeenCalledWith(NETINFO_CONFIGURATION);
});

it('keeps NetInfo usable when configuring fails', () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (NetInfo.configure as jest.Mock).mockImplementationOnce(() => {
    throw new Error('native module missing');
  });
  expect(() => configureNetInfo(NetInfo)).not.toThrow();
  expect(console.warn).toHaveBeenCalled();
});

it('configures NetInfo before useNetworkChange subscribes', async () => {
  await ReactTestRenderer.act(async () => {
    ReactTestRenderer.create(<Probe />);
  });
  const configure = NetInfo.configure as jest.Mock;
  const subscribe = NetInfo.addEventListener as jest.Mock;
  expect(configure).toHaveBeenCalledWith(NETINFO_CONFIGURATION);
  expect(subscribe).toHaveBeenCalled();
  expect(configure.mock.invocationCallOrder[0]).toBeLessThan(
    subscribe.mock.invocationCallOrder[0],
  );
});
