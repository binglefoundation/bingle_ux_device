/**
 * @format
 */
// Telling the engine about network changes (bingle_ux_rn#211): a connection type change, a
// reconnect, a Wi-Fi address or subnet change (#26), the skipped first event, the 30 s
// foreground threshold, and the recheck on every return to the foreground (#26 part 2).

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../src/api/client';
import {
  BACKGROUND_NETWORK_RECHECK_MS,
  RETURN_RECHECK_DELAY_MS,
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
// What NetInfo.refresh() reads when the app returns, or null to deliver nothing.
let current: object | null = null;

beforeEach(() => {
  jest.clearAllMocks();
  (NetInfo.addEventListener as jest.Mock).mockImplementation(listener => {
    netInfoListener = listener;
    return unsubscribe;
  });
  current = null;
  // Like the real refresh(): later, it passes the state it read to every listener.
  (NetInfo.refresh as jest.Mock).mockImplementation(async () => {
    await Promise.resolve();
    if (current !== null) {
      netInfoListener(current);
    }
    return current;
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

// Probes still mounted, unmounted after each test so no second read outlives it.
let mounted: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(async () => {
  for (const renderer of mounted) {
    await ReactTestRenderer.act(async () => renderer.unmount());
  }
  mounted = [];
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const render = async (active = true) => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={active} />);
  });
  mounted.push(renderer!);
  return renderer!;
};

const network = (
  type: string,
  isConnected: boolean | null = true,
  details: object | null = null,
) => netInfoListener({ type, isConnected, details });

const wifiState = (
  ipAddress: string | null,
  subnet: string | null = '255.255.255.0',
) => ({
  type: 'wifi',
  isConnected: true,
  details: { ipAddress, subnet, ssid: null, bssid: null },
});

const wifi = (ipAddress: string | null, subnet?: string | null) =>
  netInfoListener(wifiState(ipAddress, subnet));

const settle = () =>
  ReactTestRenderer.act(async () => {
    await new Promise<void>(resolve => setImmediate(() => resolve()));
  });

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

describe('a change made while the app was in the background (#26 part 2)', () => {
  // Fake timers hold the second read after a return until a test moves time on.
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ['setImmediate', 'Date', 'nextTick', 'queueMicrotask'],
    });
  });

  // Back after `ms`, with the network NetInfo reads on return set to `state`.
  const returnTo = async (ms: number, state: object) => {
    appStateHandler('background');
    now += ms;
    current = state;
    appStateHandler('active');
    await settle();
  };
  const quick = BACKGROUND_NETWORK_RECHECK_MS - 1;

  it('reads the network again on every return to the foreground', async () => {
    await render();
    await returnTo(quick, wifiState('192.168.1.20'));
    await returnTo(quick, wifiState('192.168.1.20'));
    expect(NetInfo.refresh).toHaveBeenCalledTimes(2);
  });

  it('tells the engine once when a quick return finds a new Wi-Fi address', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(quick, wifiState(null, null));
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (wifi address changed); telling the engine',
    );
  });

  it('tells the engine once when a quick return finds a new subnet', async () => {
    await render();
    wifi('10.0.0.5', '255.255.255.0');
    await returnTo(quick, wifiState('10.0.0.5', '255.255.0.0'));
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('tells the engine once when a quick return finds a different connection type', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(quick, {
      type: 'cellular',
      isConnected: true,
      details: null,
    });
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (connection type wifi to cellular); telling the engine',
    );
  });

  it('does nothing when a quick return finds the network unchanged', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(quick, wifiState('192.168.1.20'));
    expect(networkChange).not.toHaveBeenCalled();
  });

  it('tells the engine once, not twice, when a long absence also changed the address', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(BACKGROUND_NETWORK_RECHECK_MS + 1, wifiState(null, null));
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (back from the background); telling the engine',
    );
  });

  it('reports a later change after a long absence, having stored the state the return found', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(BACKGROUND_NETWORK_RECHECK_MS + 1, wifiState(null, null));
    wifi(null, null);
    expect(networkChange).toHaveBeenCalledTimes(1);
    wifi('192.168.1.21');
    expect(networkChange).toHaveBeenCalledTimes(2);
  });

  it('does not report the same change again when NetInfo delivers it later', async () => {
    await render();
    wifi('192.168.1.20');
    await returnTo(quick, wifiState(null, null));
    wifi(null, null);
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('logs a failed refresh without throwing, and keeps the 30 s rule', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    (NetInfo.refresh as jest.Mock).mockRejectedValue(new Error('no module'));
    await render();
    wifi('192.168.1.20');
    await returnTo(quick, wifiState(null, null));
    expect(networkChange).not.toHaveBeenCalled();
    await returnTo(BACKGROUND_NETWORK_RECHECK_MS + 1, wifiState(null, null));
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'Network not rechecked on return to the app:',
      expect.any(Error),
    );
    wifi('192.168.1.21');
    expect(networkChange).toHaveBeenCalledTimes(2);
  });
});

describe('a second read a few seconds after a return (#26, 21 Dec 2026 device run)', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ['setImmediate', 'Date', 'nextTick', 'queueMicrotask'],
    });
  });

  // Back after `ms`, finding `state` at first; DHCP then gives `later`.
  const returnTo = async (ms: number, state: object) => {
    appStateHandler('background');
    now += ms;
    current = state;
    appStateHandler('active');
    await settle();
  };
  const secondRead = async () => {
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(RETURN_RECHECK_DELAY_MS);
    });
    await settle();
  };
  const quick = BACKGROUND_NETWORK_RECHECK_MS - 1;
  const manual = '10.99.99.99';
  const dhcp = '192.168.77.135';

  it('reads the network again a few seconds after the return', async () => {
    await render();
    await returnTo(quick, wifiState(manual));
    expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
    await secondRead();
    expect(NetInfo.refresh).toHaveBeenCalledTimes(2);
  });

  it('tells the engine once when the address arrives just after a quick return', async () => {
    await render();
    wifi(manual);
    await returnTo(quick, wifiState(manual));
    expect(networkChange).not.toHaveBeenCalled();
    current = wifiState(dhcp);
    await secondRead();
    expect(networkChange).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (wifi address changed); telling the engine',
    );
  });

  it('tells the engine again when the address arrives just after a long absence', async () => {
    await render();
    wifi(manual);
    await returnTo(BACKGROUND_NETWORK_RECHECK_MS + 1, wifiState(manual));
    expect(networkChange).toHaveBeenCalledTimes(1);
    current = wifiState(dhcp);
    await secondRead();
    expect(networkChange).toHaveBeenCalledTimes(2);
  });

  it('does not report a change the first read already reported', async () => {
    await render();
    wifi(manual);
    await returnTo(quick, wifiState(dhcp));
    await secondRead();
    expect(networkChange).toHaveBeenCalledTimes(1);
  });

  it('skips the second read when the app goes back to the background first', async () => {
    await render();
    await returnTo(quick, wifiState(manual));
    appStateHandler('background');
    await secondRead();
    expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps only the latest return's second read", async () => {
    await render();
    await returnTo(quick, wifiState(manual));
    await returnTo(quick, wifiState(manual));
    await secondRead();
    expect(NetInfo.refresh).toHaveBeenCalledTimes(3);
  });

  it('skips the second read once unmounted', async () => {
    const renderer = await render();
    await returnTo(quick, wifiState(manual));
    await ReactTestRenderer.act(async () => renderer.unmount());
    mounted = [];
    await secondRead();
    expect(NetInfo.refresh).toHaveBeenCalledTimes(1);
  });

  it('still reads again after a failed first read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await render();
    wifi(manual);
    (NetInfo.refresh as jest.Mock).mockRejectedValueOnce(new Error('busy'));
    await returnTo(quick, wifiState(dhcp));
    expect(warn).toHaveBeenCalled();
    await secondRead();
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
  mounted = [];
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

// The mock above stands in for NetInfo. These run NetInfo's own JavaScript
// against a fake native module, to guard what the hook relies on in the
// library: refresh() asks the native side again and passes the result to every
// listener, while fetch() returns the last state without asking. A NetInfo
// upgrade that changes either fails here.
describe("NetInfo's own refresh() and fetch() (#26 part 2)", () => {
  const nativeState = (ipAddress: string | null) => ({
    type: 'wifi',
    isConnected: true,
    // A boolean here keeps NetInfo from making its own reachability request.
    isInternetReachable: true,
    details: { ipAddress, subnet: '255.255.255.0', ssid: null, bssid: null },
  });

  // Loads the real NetInfo and the hook in a fresh module registry, with the
  // native module reading `read.current`.
  const loadReal = () => {
    jest.resetModules();
    jest.doMock('@react-native-community/netinfo', () =>
      jest.requireActual('@react-native-community/netinfo'),
    );
    const read = { current: nativeState('192.168.1.20') };
    const RN = require('react-native');
    RN.NativeModules.RNCNetInfo = {
      configure: jest.fn(),
      addListener: jest.fn(),
      removeListeners: jest.fn(),
      getCurrentState: jest.fn(async () => read.current),
    };
    let handler: (state: string) => void = () => {};
    jest
      .spyOn(RN.AppState, 'addEventListener')
      .mockImplementation((_type: any, cb: any) => {
        handler = cb;
        return { remove: jest.fn() } as any;
      });
    const { client: freshClient } = require('../src/api/client');
    const fresh = jest
      .spyOn(freshClient, 'networkChange')
      .mockResolvedValue(undefined);
    return {
      read,
      fresh,
      appState: (state: string) => handler(state),
      NetInfo: require('@react-native-community/netinfo').default,
      hook: require('../src/hooks/useNetworkChange').useNetworkChange,
      React: require('react'),
      Renderer: require('react-test-renderer'),
    };
  };

  const flush = (Renderer: any) =>
    Renderer.act(async () => {
      await new Promise<void>(resolve => setImmediate(() => resolve()));
    });

  it('reports an address changed in the background once the app returns', async () => {
    const real = loadReal();
    const FreshProbe = () => {
      real.hook(true);
      return null;
    };
    let renderer: any;
    await real.Renderer.act(async () => {
      renderer = real.Renderer.create(real.React.createElement(FreshProbe));
    });
    await flush(real.Renderer);

    real.appState('background');
    real.read.current = nativeState(null);
    real.appState('active');
    await flush(real.Renderer);

    expect(real.fresh).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith(
      'Network may have changed (wifi address changed); telling the engine',
    );
    await real.Renderer.act(async () => renderer.unmount());
  });

  it('fetch() returns the state NetInfo last saw, without asking again', async () => {
    const real = loadReal();
    await expect(real.NetInfo.fetch()).resolves.toMatchObject({
      details: { ipAddress: '192.168.1.20' },
    });
    real.read.current = nativeState(null);
    await expect(real.NetInfo.fetch()).resolves.toMatchObject({
      details: { ipAddress: '192.168.1.20' },
    });
    await expect(real.NetInfo.refresh()).resolves.toMatchObject({
      details: { ipAddress: null },
    });
  });
});
