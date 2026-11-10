import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, TextInput, TouchableOpacity } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { SendIcon } from '../src/components/Icons';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';
import * as contentFilter from '../src/api/contentFilter';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockShowBoundary = jest.fn();
jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: mockShowBoundary }),
}));

describe('ChatScreen send decision (offline queue vs live send)', () => {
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
    jest.spyOn(client, 'sendMessageToHandle').mockResolvedValue(undefined);
    jest.spyOn(client, 'queueMessage').mockResolvedValue(undefined);
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
    jest
      .spyOn(contentFilter, 'loadContentFilter')
      .mockResolvedValue(contentFilter.createContentFilter(true));
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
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

  const send = async (
    testRenderer: ReactTestRenderer.ReactTestRenderer,
    text: string,
  ) => {
    const input = testRenderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText(text);
    });
    const sendButton = testRenderer.root
      .findAllByType(TouchableOpacity)
      .find(node => node.findAllByType(SendIcon).length > 0);
    if (!sendButton) {
      throw new Error('Send button not found');
    }
    await ReactTestRenderer.act(async () => {
      await sendButton.props.onPress();
    });
  };

  // Issue #38: iOS applies a pending autocorrection when the field stops
  // editing, not when Send is tapped. The mock blur stands in for UIKit: it
  // reports the corrected text, then the blur.
  it('sends the autocorrected text and leaves the composer empty', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');

    const testRenderer = await renderChat();
    const input = testRenderer.root.findByType(TextInput);
    const instance = input.instance;
    instance.isFocused.mockReturnValueOnce(true);
    instance.blur.mockImplementationOnce(() => {
      input.props.onChangeText('Hello grumpy');
      input.props.onBlur();
    });

    await send(testRenderer, 'Hello grimpj');

    expect(client.sendMessageToHandle).toHaveBeenCalledWith(
      'bob',
      'Hello grumpy',
    );
    expect(instance.focus).toHaveBeenCalled();
    const composer = testRenderer.root.findByType(TextInput);
    expect(composer.props.value).toBe('');
    // The field stays editable while sending, so nothing ends editing later
    // and drops a correction into the emptied composer.
    expect(composer.props.editable).toBeUndefined();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('sends the text as typed when the blur never arrives', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');

    const testRenderer = await renderChat();
    const instance = testRenderer.root.findByType(TextInput).instance;
    instance.isFocused.mockReturnValueOnce(true);
    instance.blur.mockImplementationOnce(() => undefined);

    await send(testRenderer, 'hello there');

    expect(client.sendMessageToHandle).toHaveBeenCalledWith(
      'bob',
      'hello there',
    );
    expect(testRenderer.root.findByType(TextInput).props.value).toBe('');

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('queues as pending when the NAT type reports NoConnection, without probing', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('NoConnection');

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    // Offline: the message is queued (shows as a pending bubble), the live send
    // path is skipped, and the cheap NoConnection signal means no reachability
    // probe is needed.
    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
    expect(client.sendMessageToHandle).not.toHaveBeenCalled();
    expect(client.networkAvailable).not.toHaveBeenCalled();
    // No error popup.
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('queues as pending when the transport is up but the network probe reports unavailable', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');
    (client.networkAvailable as jest.Mock).mockResolvedValue(false);

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    expect(client.networkAvailable).toHaveBeenCalledWith(false);
    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
    expect(client.sendMessageToHandle).not.toHaveBeenCalled();
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('sends live when the transport is up and the network is reachable', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    expect(client.sendMessageToHandle).toHaveBeenCalledWith(
      'bob',
      'hello there',
    );
    expect(client.queueMessage).not.toHaveBeenCalled();
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('falls back to queuing (no popup) when a live send hits a transient failure', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');
    (client.sendMessageToHandle as jest.Mock).mockRejectedValue(
      new Error('HostUnreachable'),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    expect(client.sendMessageToHandle).toHaveBeenCalledTimes(1);
    // Recoverable: fall back to the pending queue rather than surfacing an error.
    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // Issue #14: NAT looks connected (NATRestricted) but the peer never responds.
  // The reliable transport rejects with these signatures; each must queue as a
  // pending bubble, not raise the error+retry popup.
  it.each([
    'no ACK_COMPLETE received after 3 retries for tx_id=115',
    '[DtlsReliablePacketTransport::send] timed out waiting 2s for ACK_COMPLETE tx_id=115',
    'Sending is failing',
    'Retryable error: [DtlsReliablePacketTransport::send] no ACK_COMPLETE received after 3 retries',
  ])('queues (no popup) when a live send fails with %p', async errorMessage => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('NATRestricted');
    (client.sendMessageToHandle as jest.Mock).mockRejectedValue(
      new Error(errorMessage),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    expect(client.sendMessageToHandle).toHaveBeenCalledTimes(1);
    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('escalates a genuinely fatal live send error to the ErrorBoundary', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');
    (client.sendMessageToHandle as jest.Mock).mockRejectedValue(
      new Error('corrupt state'),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello');

    expect(mockShowBoundary).toHaveBeenCalledTimes(1);
    // A fatal failure is not silently re-queued.
    expect(client.queueMessage).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // Issue #32: the outbound content filter hard-blocks before encrypt/send.
  it('hard-blocks a message that matches the content filter', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');

    const testRenderer = await renderChat();
    await send(testRenderer, 'what the fuuuck');

    expect(contentFilter.loadContentFilter).toHaveBeenCalledWith('testnet');
    expect(client.sendMessageToHandle).not.toHaveBeenCalled();
    expect(client.queueMessage).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith(
      'Message not sent',
      expect.stringContaining("isn't allowed"),
    );
    // The text stays in the composer so the user can edit it.
    expect(testRenderer.root.findByType(TextInput).props.value).toBe(
      'what the fuuuck',
    );
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('sends a matching message when the content filter is disabled', async () => {
    jest.spyOn(client, 'getNatType').mockResolvedValue('FullCone');
    (contentFilter.loadContentFilter as jest.Mock).mockResolvedValue(
      contentFilter.createContentFilter(false),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'what the fuuuck');

    expect(client.sendMessageToHandle).toHaveBeenCalledWith(
      'bob',
      'what the fuuuck',
    );
    expect(Alert.alert).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
