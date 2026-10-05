import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Linking, Text } from 'react-native';
import AboutScreen from '../src/screens/AboutScreen';
import { client } from '../src/api/client';
import { APP_VERSION, REPO_URL_APP, REPO_URL_CORE } from '../src/constants';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('AboutScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getNetwork').mockResolvedValue('mainnet');
    jest.spyOn(client, 'getVersion').mockResolvedValue({
      version: '0.2.5',
      gitSha: 'abc1234',
      buildTimestamp: '2026-07-27T00:00:00Z',
      buildNumber: '42',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const navigation = { goBack: jest.fn() };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AboutScreen navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const allText = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');

  it('shows the network + app version and the core build details', async () => {
    const { renderer } = await render();

    const text = allText(renderer);
    // The header shows the network alongside the app's own package version, so
    // track APP_VERSION (derived from package.json) rather than hardcoding it.
    expect(text).toContain(`mainnet ${APP_VERSION}`);
    expect(text).toContain('abc1234'); // git sha
    expect(text).toContain('42'); // build number
    // The license statement is present.
    expect(text).toContain('MIT License');
  });

  it('falls back to "unavailable" when the core version call fails', async () => {
    (client.getVersion as jest.Mock).mockRejectedValue(new Error('no core'));

    const { renderer } = await render();

    expect(
      renderer.root.findAllByProps({ testID: 'about-core-unavailable' }).length,
    ).toBeGreaterThan(0);
  });

  it('opens the app and core repositories when their links are tapped', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

    const { renderer } = await render();

    ReactTestRenderer.act(() => {
      renderer.root.findByProps({ testID: 'about-link-app' }).props.onPress();
    });
    ReactTestRenderer.act(() => {
      renderer.root.findByProps({ testID: 'about-link-core' }).props.onPress();
    });

    expect(openSpy).toHaveBeenCalledWith(REPO_URL_APP);
    expect(openSpy).toHaveBeenCalledWith(REPO_URL_CORE);
  });

  it('closes via the back button', async () => {
    const { renderer, navigation } = await render();

    ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({ testID: 'about-back-button' })
        .props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});
