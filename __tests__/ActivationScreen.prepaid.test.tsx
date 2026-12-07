import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Image, Text } from 'react-native';
import ActivationScreen from '../src/screens/ActivationScreen';
import { client } from '../src/api/client';

// A prepaid build (issue bingle_ux_rn#106) must never show Algo funding: no address, amount,
// QR code or wallet link, and no keypair generation.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const allText = (renderer: ReactTestRenderer.ReactTestRenderer): string =>
  renderer.root
    .findAllByType(Text)
    .map(node => {
      const children = node.props.children;
      return (Array.isArray(children) ? children : [children])
        .map(part => (part == null ? '' : String(part)))
        .join('');
    })
    .join('\n');

const renderWithStatus = async (
  status: 'None' | 'UNFUNDED' | 'FUNDED',
  fundingMode: 'prepaid' | 'selfFunded',
) => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status,
    requiredAlgo: 1.5,
    address: status === 'None' ? undefined : 'TEST_ADDRESS',
    handle: undefined,
  });
  jest.useFakeTimers();
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <ActivationScreen
        fundingMode={fundingMode}
        onActivated={jest.fn()}
        onBlockchainError={jest.fn()}
      />,
    );
  });
  await ReactTestRenderer.act(async () => {
    jest.runOnlyPendingTimers();
  });
  return renderer!;
};

describe('ActivationScreen in a prepaid build', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('offers only restoring an account, with no keypair generation', async () => {
    const renderer = await renderWithStatus('None', 'prepaid');
    const text = allText(renderer);
    expect(text).toContain('Restore account');
    expect(text).not.toMatch(/keypair|Algorand|Algo\b/i);
    expect(
      renderer.root.findByProps({ testID: 'activation-prepaid-none' }),
    ).toBeTruthy();
    ReactTestRenderer.act(() => {
      renderer.unmount();
    });
  });

  it('shows no address, amount, QR code or wallet link for an inactive account', async () => {
    const renderer = await renderWithStatus('UNFUNDED', 'prepaid');
    const text = allText(renderer);
    expect(text).not.toMatch(/TEST_ADDRESS|Algo|top up|Wallet/);
    expect(renderer.root.findAllByType(Image)).toHaveLength(0);
    ReactTestRenderer.act(() => {
      renderer.unmount();
    });
  });

  it('asks for a handle without mentioning funding', async () => {
    const renderer = await renderWithStatus('FUNDED', 'prepaid');
    const text = allText(renderer);
    expect(text).toContain('Choose your handle');
    expect(text).not.toMatch(/funded/i);
    ReactTestRenderer.act(() => {
      renderer.unmount();
    });
  });

  it('still shows the funding screen in a self-funded build', async () => {
    const renderer = await renderWithStatus('UNFUNDED', 'selfFunded');
    expect(allText(renderer)).toMatch(/top up/);
    ReactTestRenderer.act(() => {
      renderer.unmount();
    });
  });
});
