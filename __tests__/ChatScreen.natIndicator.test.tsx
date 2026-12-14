import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { NatIndicator } from '../src/components/NatIndicator';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockShowBoundary = jest.fn();
jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: mockShowBoundary }),
}));

// Issue bingle_ux_rn#2: on a connectivity outage the backend reports NAT type "Unknown"
// (UDP STUN-blocked) and never emits an onListening(false), so the indicator
// must be disambiguated via a reachability probe rather than sitting on the
// ambiguous startup "Unknown" state.
describe('ChatScreen NAT indicator during an outage', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.clearAllMocks();
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'me',
    });
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'algorandReachable').mockResolvedValue(false);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderChat = async () => {
    const route = { params: { handle: 'bob', name: 'Bob' } };
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const indicator = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root.findByType(NatIndicator).props;
  const natType = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    indicator(testRenderer).natType;

  it('shows NoConnection when NAT is Unknown and the transport is unreachable', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    (client.networkAvailable as jest.Mock).mockResolvedValue(false);

    const testRenderer = await renderChat();

    expect(client.networkAvailable).toHaveBeenCalledWith(false);
    expect(natType(testRenderer)).toBe('NoConnection');
    // An IPv6 still Unknown reads as no connection too, so the icon is red.
    expect(indicator(testRenderer).natTypeV6).toBe('NoConnection');

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // Issue bingle_ux_rn#204: on an IPv6-only (NAT64) network STUN can fail while the
  // Algorand node still answers; that is not an outage.
  it('keeps Unknown when the transport has no route but an Algorand read succeeded', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    (client.networkAvailable as jest.Mock).mockResolvedValue(false);
    (client.algorandReachable as jest.Mock).mockResolvedValue(true);

    const testRenderer = await renderChat();

    expect(client.algorandReachable).toHaveBeenCalled();
    expect(natType(testRenderer)).toBe('Unknown');

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('shows NoConnection when the Algorand probe rejects too', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    (client.networkAvailable as jest.Mock).mockResolvedValue(false);
    (client.algorandReachable as jest.Mock).mockRejectedValue(
      new Error('NoBlockchain'),
    );

    const testRenderer = await renderChat();

    expect(natType(testRenderer)).toBe('NoConnection');
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('keeps Unknown when NAT is Unknown but the transport is reachable (cold start)', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    (client.networkAvailable as jest.Mock).mockResolvedValue(true);

    const testRenderer = await renderChat();

    expect(natType(testRenderer)).toBe('Unknown');
    expect(client.algorandReachable).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('treats an unreachable probe (rejection) as NoConnection', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    (client.networkAvailable as jest.Mock).mockRejectedValue(
      new Error('probe failed'),
    );

    const testRenderer = await renderChat();

    expect(natType(testRenderer)).toBe('NoConnection');
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('uses a resolved NAT type as-is without an extra reachability probe', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });

    const testRenderer = await renderChat();

    expect(natType(testRenderer)).toBe('Restricted');
    expect(client.networkAvailable).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // Issue #17: an IPv6-only device that works never shows "No connection", so a
  // working IPv6 is authoritative and skips the probe.
  it.each(['Open', 'OpenFirewalled'])(
    'keeps IPv4 Unknown without a probe when IPv6 is %s',
    async v6 => {
      jest.spyOn(client, 'getNatType').mockResolvedValue({
        nat_type: 'Unknown',
        nat_type_v6: v6,
        ip_family_in_use: 'V6',
        ipv4_via_nat64: true,
      });
      (client.networkAvailable as jest.Mock).mockResolvedValue(false);

      const testRenderer = await renderChat();

      expect(client.networkAvailable).not.toHaveBeenCalled();
      expect(indicator(testRenderer)).toMatchObject({
        natType: 'Unknown',
        natTypeV6: v6,
        ipFamilyInUse: 'V6',
        ipv4ViaNat64: true,
      });

      ReactTestRenderer.act(() => testRenderer.unmount());
    },
  );

  it('keeps an IPv6 None when the probe fails', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Unknown', nat_type_v6: 'None' });
    (client.networkAvailable as jest.Mock).mockResolvedValue(false);

    const testRenderer = await renderChat();

    expect(indicator(testRenderer)).toMatchObject({
      natType: 'NoConnection',
      natTypeV6: 'None',
    });

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('passes the onListening fields through, and no connection when it stops listening', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });

    const testRenderer = await renderChat();

    ReactTestRenderer.act(() => {
      DeviceEventEmitter.emit('bingle:onListening', {
        listening: true,
        nat_type: 'Symmetric',
        nat_type_v6: 'OpenFirewalled',
        ip_family_in_use: 'Both',
        ipv4_via_nat64: false,
      });
    });
    expect(indicator(testRenderer)).toMatchObject({
      natType: 'Symmetric',
      natTypeV6: 'OpenFirewalled',
      ipFamilyInUse: 'Both',
      ipv4ViaNat64: false,
    });

    ReactTestRenderer.act(() => {
      DeviceEventEmitter.emit('bingle:onListening', {
        listening: false,
        nat_type: 'Unknown',
        nat_type_v6: 'Unknown',
        ip_family_in_use: 'None',
        ipv4_via_nat64: false,
      });
    });
    expect(indicator(testRenderer)).toMatchObject({
      natType: 'NoConnection',
      natTypeV6: 'NoConnection',
      ipFamilyInUse: 'None',
    });

    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
