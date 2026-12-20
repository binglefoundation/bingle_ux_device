// Long-press menu on a received message on Android (issue #42): a sheet with Info, Report,
// Block and Cancel, in place of Android's Alert.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Platform } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import MessageActionSheet from '../src/components/MessageActionSheet';
import { client, Message } from '../src/api/client';
import * as report from '../src/api/report';
import * as blocking from '../src/api/blocking';
import * as buildConfig from '../src/api/applicationBuildConfig';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const MESSAGES: Message[] = [
  {
    id: 'received',
    text: 'hi from bob',
    sender: 'bob',
    sentAt: new Date(Date.UTC(2026, 9, 15, 12)).toISOString(),
    signature: 'sig',
    algoAddress: 'BOB_ADDR',
  },
];

describe('ChatScreen message long-press on Android', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(client, 'getMessages').mockResolvedValue(MESSAGES);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ALICE_ADDR',
      handle: 'alice',
    });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: true, reportHandle: 'rep' });
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(true);
    // Android reads the build config from the APK's assets, which jest lacks.
    jest
      .spyOn(buildConfig, 'loadApplicationBuildConfig')
      .mockResolvedValue({} as buildConfig.ApplicationBuildConfig);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const route = { params: { handle: 'bob', name: 'Bob' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const longPress = async (renderer: ReactTestRenderer.ReactTestRenderer) => {
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'message-bubble-received' })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });
  };

  const sheet = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findByType(MessageActionSheet);

  it('shows every action in a sheet with Cancel, not an Alert', async () => {
    const { renderer } = await render();
    expect(sheet(renderer).props.actions).toBeNull();

    await longPress(renderer);

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(
      sheet(renderer).props.actions.map((a: { label: string }) => a.label),
    ).toEqual(['Info', 'Report', 'Block']);
    expect(sheet(renderer).props.bottomInset).toBe(24);
    for (const id of ['info', 'report', 'block', 'cancel']) {
      expect(
        renderer.root.findAllByProps({ testID: `message-action-${id}` }).length,
      ).toBeGreaterThan(0);
    }

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('Report closes the sheet and opens the report flow', async () => {
    const { renderer, navigation } = await render();
    await longPress(renderer);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findAllByProps({ testID: 'message-action-report' })[0]
        .props.onPress();
    });

    expect(sheet(renderer).props.actions).toBeNull();
    expect(navigation.navigate).toHaveBeenCalledWith('Report', {
      handle: 'bob',
      messageId: 'received',
    });

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('Cancel closes the sheet without acting', async () => {
    const { renderer, navigation } = await render();
    await longPress(renderer);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findAllByProps({ testID: 'message-action-cancel' })[0]
        .props.onPress();
    });

    expect(sheet(renderer).props.actions).toBeNull();
    expect(navigation.navigate).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => renderer.unmount());
  });
});
