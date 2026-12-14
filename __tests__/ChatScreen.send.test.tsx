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

describe('ChatScreen send (always queued, bingle_ux_rn#43)', () => {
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

  // Issue bingle_ux_rn#38: iOS applies a pending autocorrection when the field stops
  // editing, not when Send is tapped. The mock blur stands in for UIKit: it
  // reports the corrected text, then the blur.
  it('sends the autocorrected text and leaves the composer empty', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });

    const testRenderer = await renderChat();
    const input = testRenderer.root.findByType(TextInput);
    const instance = input.instance;
    instance.isFocused.mockReturnValueOnce(true);
    instance.blur.mockImplementationOnce(() => {
      input.props.onChangeText('Hello grumpy');
      input.props.onBlur();
    });

    await send(testRenderer, 'Hello grimpj');

    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'Hello grumpy');
    expect(instance.focus).toHaveBeenCalled();
    const composer = testRenderer.root.findByType(TextInput);
    expect(composer.props.value).toBe('');
    // The field stays editable while sending, so nothing ends editing later
    // and drops a correction into the emptied composer.
    expect(composer.props.editable).toBeUndefined();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('sends the text as typed when the blur never arrives', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });

    const testRenderer = await renderChat();
    const instance = testRenderer.root.findByType(TextInput).instance;
    instance.isFocused.mockReturnValueOnce(true);
    instance.blur.mockImplementationOnce(() => undefined);

    await send(testRenderer, 'hello there');

    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
    expect(testRenderer.root.findByType(TextInput).props.value).toBe('');

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it.each(['FullCone', 'NATRestricted', 'NoConnection'])(
    'queues without a live send or a probe when the NAT type is %p',
    async nat => {
      jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: nat });

      const testRenderer = await renderChat();
      (client.networkAvailable as jest.Mock).mockClear();
      await send(testRenderer, 'hello there');

      // Queuing returns at once and the message shows as a pending bubble; the
      // engine's sender delivers it, live or through the Mailbox.
      expect(client.queueMessage).toHaveBeenCalledWith('bob', 'hello there');
      expect(client.sendMessageToHandle).not.toHaveBeenCalled();
      expect(client.networkAvailable).not.toHaveBeenCalled();
      expect(mockShowBoundary).not.toHaveBeenCalled();

      ReactTestRenderer.act(() => testRenderer.unmount());
    },
  );

  it('shows the queued message once it is queued', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    const pending = {
      id: 'm1',
      sender: 'me',
      text: 'hello there',
      sentAt: new Date().toISOString(),
      isPending: true,
    };
    (client.queueMessage as jest.Mock).mockImplementation(async () => {
      (client.getMessages as jest.Mock).mockResolvedValue([pending]);
    });

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    const bubbles = testRenderer.root.findAll(
      node => node.props.testID === 'message-bubble-m1',
    );
    expect(bubbles.length).toBeGreaterThan(0);

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('restores the text and escalates when queuing fails', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    (client.queueMessage as jest.Mock).mockRejectedValue(
      new Error('corrupt state'),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello');

    expect(mockShowBoundary).toHaveBeenCalledTimes(1);
    expect(testRenderer.root.findByType(TextInput).props.value).toBe('hello');

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // Issue bingle_ux_rn#32: the outbound content filter hard-blocks before encrypt/send.
  it('hard-blocks a message that matches the content filter', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });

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
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    (contentFilter.loadContentFilter as jest.Mock).mockResolvedValue(
      contentFilter.createContentFilter(false),
    );

    const testRenderer = await renderChat();
    await send(testRenderer, 'what the fuuuck');

    expect(client.queueMessage).toHaveBeenCalledWith('bob', 'what the fuuuck');
    expect(Alert.alert).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // bingle_ux_rn#214: a chat opened before the block was found can't send to the user.
  it('refuses to send to a blocked user', async () => {
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    jest.spyOn(client, 'isBlocked').mockResolvedValue(true);

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello');

    expect(client.isBlocked).toHaveBeenCalledWith('bob');
    expect(client.queueMessage).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith(
      'Message not sent',
      "This user can't be messaged.",
    );
    expect(mockShowBoundary).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
