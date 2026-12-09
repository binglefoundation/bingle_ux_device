/**
 * @format
 */
// Telling the engine about network changes (bingle_ux_rn#211): a connection type change, a
// reconnect, a Wi-Fi address or subnet change (#26), the skipped first event, and the 30 s
// foreground threshold.

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../src/api/client';
import {
  BACKGROUND_NETWORK_RECHECK_MS,
  useNetworkChange,
} from '../src/hooks/useNetworkChange';

const Probe = ({ active }: { active: boolean }) => {
  useNetworkChange(active);
  return null;
};

let netInfoListener: (state: object) => void = () => {};
let appStateHandler: (state: string) => void = () => {};
const unsubscribe = jest.fn();
const removeAppState = jest.fn();
let networkChange: jest.SpyInstance;
let now = 1_000_000;

beforeEach(() => {
  jest.clearAllMocks();
  (NetInfo.addEventListener as jest.Mock).mockImplementation(listener => {
    netInfoListener = listener;
    return unsubscribe;
  });
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type: string, handler: any) => {
      appStateHandler = handler;
      return { remove: removeAppState } as any;
    });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  networkChange = jest
    .spyOn(client, 'networkChange')
    .mockResolvedValue(undefined);
});

afterEach(() => jest.restoreAllMocks());

const render = async (active = true) => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={active} />);
  });
  return renderer!;
};

const network = (
  type: string,
  isConnected: boolean | null = true,
  details: object | null = null,
) => netInfoListener({ type, isConnected, details });

const wifi = (
  ipAddress: string | null,
  subnet: string | null = '255.255.255.0',
) => network('wifi', true, { ipAddress, subnet, ssid: null, bssid: null });

describe('network events', () => {
  it('skips the first event, which is the state at subscription', async () => {
    await render();
    network('wifi');
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('tells the engine once when Wi-Fi changes to cellular', async () => {
    await render();
    network('wifi');
    network('cellular');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('ignores an event with nothing changed', async () => {
    await render();
    network('wifi');
    network('wifi');
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('waits for the next connection when the connection is lost', async () => {
    await render();
    network('wifi');
    network('none', false);
    expect(networkChange).not.toHaveBeenCalled();
    network('cellular');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('tells the engine when the same connection type comes back', async () => {
    await render();
    network('wifi');
    network('wifi', false);
    network('wifi');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('treats an unknown connected state as connected', async () => {
    await render();
    network('wifi');
    network('cellular', null);
    expect(networkChange).toHaveBeenCalledTimes(1);
  });
});

describe('Wi-Fi address changes (#26)', () => {
  it('tells the engine once when only the address changes, as in a Wi-Fi to Wi-Fi switch', async () => {
    await render();
    wifi('192.168.64.2');
    wifi('192.168.1.20');
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (wifi address changed); telling the engine',
    );
  });

  it('tells the engine once when an IPv4 address appears on the same Wi-Fi', async () => {
    await render();
    wifi(null, null);
    wifi('192.168.1.20');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('tells the engine once when the IPv4 address disappears from the same Wi-Fi', async () => {
    await render();
    wifi('192.168.1.20');
    wifi(null, null);
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('tells the engine once when only the subnet changes', async () => {
    await render();
    wifi('10.0.0.5', '255.255.255.0');
    wifi('10.0.0.5', '255.255.0.0');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the details repeat unchanged', async () => {
    await render();
    wifi('192.168.1.20');
    wifi('192.168.1.20');
    wifi('192.168.1.20');
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('tells the engine once when Wi-Fi reconnects with a new address', async () => {
    await render();
    wifi('192.168.1.20');
    network('wifi', false);
    wifi('192.168.64.2');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('compares the address on Ethernet too', async () => {
    await render();
    network('ethernet', true, { ipAddress: '10.0.0.5', subnet: '255.0.0.0' });
    network('ethernet', true, { ipAddress: '10.0.0.6', subnet: '255.0.0.0' });
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('ignores changed cellular details', async () => {
    await render();
    network('cellular', true, { cellularGeneration: '4g', carrier: 'A' });
    network('cellular', true, { cellularGeneration: '5g', carrier: 'A' });
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('keeps addresses out of the log', async () => {
    await render();
    wifi('192.168.64.2');
    wifi('192.168.1.20');
    const logged = (console.log as jest.Mock).mock.calls.flat().join(' ');
    expect(logged).not.toContain('192.168');
  });
});

describe('returning to the foreground', () => {
  const away = (ms: number) => {
    appStateHandler('background');
    now += ms;
    appStateHandler('active');
  };

  it('tells the engine after more than 30 s in the background', async () => {
    await render();
    away(BACKGROUND_NETWORK_RECHECK_MS + 1);
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('does nothing after a quick app switch', async () => {
    await render();
    away(BACKGROUND_NETWORK_RECHECK_MS);
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('ignores the inactive flicker of the app switcher', async () => {
    await render();
    appStateHandler('inactive');
    now += BACKGROUND_NETWORK_RECHECK_MS * 2;
    appStateHandler('active');
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('counts from when the app first went to the background', async () => {
    await render();
    appStateHandler('background');
    now += BACKGROUND_NETWORK_RECHECK_MS;
    appStateHandler('inactive');
    appStateHandler('background');
    now += 2;
    appStateHandler('active');
    expect(networkChange).toHaveBeenCalledTimes(1);
  });
});

it('does nothing until the account is active', async () => {
  await render(false);
  expect(NetInfo.addEventListener).not.toHaveBeenCalled();
  expect(AppState.addEventListener).not.toHaveBeenCalled();
});

it('unsubscribes from both when unmounted', async () => {
  const renderer = await render();
  await ReactTestRenderer.act(async () => renderer.unmount());
  expect(unsubscribe).toHaveBeenCalled();
  expect(removeAppState).toHaveBeenCalled();
});

describe('client.networkChange', () => {
  it('passes the call to the engine once it is initialised', async () => {
    networkChange.mockRestore();
    await client.getNatType(); // initialises
    await client.networkChange();
    expect(BingleJsi.networkChange).toHaveBeenCalledTimes(1);
  });

  it('logs a failure instead of throwing it', async () => {
    networkChange.mockRestore();
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});
    await client.getNatType();
    (BingleJsi.networkChange as jest.Mock).mockRejectedValueOnce(
      new Error('no route'),
    );
    await expect(client.networkChange()).resolves.toBeUndefined();
    expect(info).toHaveBeenCalledWith(
      'BingleJsi.networkChange() failed:',
      expect.any(Error),
    );
  });
});

describe('a build without NetInfo linked', () => {
  it('still starts, logs it, and keeps the foreground check', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.resetModules();
    jest.doMock('@react-native-community/netinfo', () => {
      throw new Error('NativeModule.RNCNetInfo is null');
    });
    const RN = require('react-native');
    const { client: freshClient } = require('../src/api/client');
    const fresh = jest
      .spyOn(freshClient, 'networkChange')
      .mockResolvedValue(undefined);
    let handler: (state: string) => void = () => {};
    jest
      .spyOn(RN.AppState, 'addEventListener')
      .mockImplementation((_type: any, cb: any) => {
        handler = cb;
        return { remove: jest.fn() } as any;
      });
    const {
      useNetworkChange: freshHook,
    } = require('../src/hooks/useNetworkChange');
    const FreshProbe = () => {
      freshHook(true);
      return null;
    };
    const FreshReact = require('react');
    const FreshRenderer = require('react-test-renderer');
    let renderer: any;
    await FreshRenderer.act(async () => {
      renderer = FreshRenderer.create(FreshReact.createElement(FreshProbe));
    });

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('NetInfo is not linked'),
      expect.any(Error),
    );
    handler('background');
    now += BACKGROUND_NETWORK_RECHECK_MS + 1;
    handler('active');
    expect(fresh).toHaveBeenCalledTimes(1);
    await FreshRenderer.act(async () => renderer.unmount());
  });
});
