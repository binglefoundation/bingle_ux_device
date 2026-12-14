import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TextInput, Text } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

describe('ConversationListScreen handle search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const renderScreen = async () => {
    jest.spyOn(client, 'getConversations').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    // The handle lookup is gated on the transport being up; default to online.
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);

    const navigation = {
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ConversationListScreen navigation={navigation} />,
      );
    });
    // Let the initial fetchData (conversations/nat/status) settle.
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { testRenderer: testRenderer!, navigation };
  };

  it('surfaces a match under its canonical handle', async () => {
    const partial = jest
      .spyOn(client, 'handleLookupMatches')
      .mockResolvedValue([
        { id: 'ALGO_ID', canonicalHandle: 'Relay_Staging_2', exact: false },
      ]);

    const { testRenderer } = await renderScreen();

    const searchInput = testRenderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      searchInput.props.onChangeText('rel');
    });
    // Fire the 500ms lookup debounce and settle the async lookup.
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(500);
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(partial).toHaveBeenCalledWith('rel');
    // Displayed under the canonical handle, not the typed prefix.
    expect(
      testRenderer.root
        .findAllByType(Text)
        .some(node => node.props.children === 'Relay_Staging_2'),
    ).toBe(true);
  });

  it('skips the lookup and hints offline when the transport is down', async () => {
    const partial = jest
      .spyOn(client, 'handleLookupMatches')
      .mockResolvedValue([
        { id: 'ALGO_ID', canonicalHandle: 'Relay_Staging_2', exact: false },
      ]);

    const { testRenderer } = await renderScreen();
    // renderScreen defaults networkAvailable to true; flip it after mount.
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(false);

    const searchInput = testRenderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      searchInput.props.onChangeText('rel');
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(500);
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(partial).not.toHaveBeenCalled();
    expect(
      testRenderer.root.findByProps({
        testID: 'conversation-search-offline-hint',
      }),
    ).toBeTruthy();
  });

  it('lists every match, exact match first (bingle_ux_rn#145)', async () => {
    jest.spyOn(client, 'handleLookupMatches').mockResolvedValue([
      { id: 'ADDR_EXACT', canonicalHandle: 'Sam.P.Lee', exact: true },
      { id: 'ADDR_OLDEST', canonicalHandle: 'samplee4', exact: false },
      { id: 'ADDR_NEWER', canonicalHandle: 'samplee2', exact: false },
    ]);

    const { testRenderer } = await renderScreen();

    const searchInput = testRenderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      searchInput.props.onChangeText('samplee');
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(500);
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const names = testRenderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .filter(child => ['Sam.P.Lee', 'samplee4', 'samplee2'].includes(child));
    expect(names).toEqual(['Sam.P.Lee', 'samplee4', 'samplee2']);
  });
});
