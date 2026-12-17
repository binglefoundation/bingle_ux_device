import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Linking, Text } from 'react-native';
import AboutScreen from '../src/screens/AboutScreen';
import { client } from '../src/api/client';
import * as buildConfigModule from '../src/api/applicationBuildConfig';
import * as terms from '../src/api/terms';
import { APP_VERSION, REPO_URL_APP, REPO_URL_CORE } from '../src/constants';
import * as legal from '../src/legal/terms';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const GUIDELINES_URL =
  'https://binglefoundation.github.io/bingle_rust/community-guidelines/';

const withGuidelinesUrl = (
  url: string | null,
  buildNumber: number | null = 274,
) =>
  jest
    .spyOn(buildConfigModule, 'loadApplicationBuildConfig')
    .mockResolvedValue({
      fundingMode: 'selfFunded',
      notifyGatewayUrl: null,
      pushRegistration: false,
      env: 'sandbox',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: url,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ipv6TriangleTest: false,
      bestIpFamily: null,
      ageRestrictions: false,
    });

const BASE_VERSION = {
  version: '0.2.5',
  gitSha: 'abc1234',
  buildTimestamp: '2026-07-27T00:00:00Z',
  buildNumber: '42',
};

const JSI_VERSION = {
  version: '0.3.32',
  gitSha: 'def5678',
  buildTimestamp: '2026-11-09T00:00:00Z',
  buildNumber: '57',
};

describe('AboutScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getNetwork').mockResolvedValue('mainnet');
    jest.spyOn(client, 'getVersion').mockResolvedValue(BASE_VERSION);
    // Listed out of order to check the screen puts Base first.
    jest.spyOn(client, 'getVersions').mockResolvedValue({
      JSI: JSI_VERSION,
      Base: BASE_VERSION,
    });
    withGuidelinesUrl(GUIDELINES_URL);
    jest
      .spyOn(terms, 'loadTermsAcceptance')
      .mockResolvedValue({ version: 1, acceptedAt: Date.UTC(2026, 9, 15) });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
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
    expect(text).toContain('42'); // core build number
    // The license statement is present.
    expect(text).toContain('MIT License');
  });

  it("shows the app's build number beside its version (bingle_ux_rn#125)", async () => {
    const { renderer } = await render();

    expect(
      renderer.root.findByProps({ testID: 'about-app-version' }).props.children,
    ).toBe(`mainnet ${APP_VERSION} (274)`);
    expect(allText(renderer)).toContain('Build 274');
  });

  it('shows the app version alone when the build number is unknown', async () => {
    withGuidelinesUrl(GUIDELINES_URL, null);
    const { renderer } = await render();

    expect(
      renderer.root.findByProps({ testID: 'about-app-version' }).props.children,
    ).toBe(`mainnet ${APP_VERSION}`);
  });

  it('lists every native module, Base first (bingle_ux_rn#166)', async () => {
    const { renderer } = await render();

    const modules = renderer.root
      .findAll(
        node =>
          typeof node.props.testID === 'string' &&
          node.props.testID.startsWith('about-module-') &&
          typeof node.type === 'string',
      )
      .map(node => node.props.testID);
    expect(modules).toEqual(['about-module-Base', 'about-module-JSI']);

    const jsiText = renderer.root
      .findByProps({ testID: 'about-module-JSI' })
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(jsiText).toContain('0.3.32');
    expect(jsiText).toContain('def5678');
    expect(jsiText).toContain('57');
    expect(jsiText).toContain('2026-11-09T00:00:00Z');
    expect(client.getVersion).not.toHaveBeenCalled();
  });

  it('falls back to the core version when getVersions fails (bingle_ux_rn#166)', async () => {
    (client.getVersions as jest.Mock).mockRejectedValue(new Error('old jsi'));

    const { renderer } = await render();

    expect(
      renderer.root.findAllByProps({ testID: 'about-module-JSI' }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: 'about-module-Base' }).length,
    ).toBeGreaterThan(0);
    expect(allText(renderer)).toContain('abc1234');
    expect(
      renderer.root.findAllByProps({ testID: 'about-core-unavailable' }),
    ).toHaveLength(0);
  });

  it('falls back to "unavailable" when both core version calls fail', async () => {
    (client.getVersions as jest.Mock).mockRejectedValue(new Error('no core'));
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

  it('opens the Terms of Use in-app and the Community Guidelines page', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { renderer, navigation } = await render();

    ReactTestRenderer.act(() => {
      renderer.root.findByProps({ testID: 'about-terms' }).props.onPress();
    });
    ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({ testID: 'about-community-guidelines' })
        .props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('Terms');
    expect(openSpy).toHaveBeenCalledWith(GUIDELINES_URL);
  });

  it('opens the published Terms of Use', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { renderer } = await render();

    ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({ testID: 'about-terms-online' })
        .props.onPress();
    });

    expect(openSpy).toHaveBeenCalledWith(legal.TERMS_URL);
  });

  it('hides the privacy policy link when the app has none (bingle_ux_rn#224)', async () => {
    const { renderer } = await render();
    expect(legal.PRIVACY_URL).toBeNull();
    expect(
      renderer.root.findAllByProps({ testID: 'about-privacy' }),
    ).toHaveLength(0);
  });

  it('opens the published privacy policy', async () => {
    const PRIVACY_URL = 'https://example.org/privacy';
    jest.replaceProperty(
      legal as { PRIVACY_URL: string | null },
      'PRIVACY_URL',
      PRIVACY_URL,
    );
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { renderer } = await render();

    ReactTestRenderer.act(() => {
      renderer.root.findByProps({ testID: 'about-privacy' }).props.onPress();
    });

    expect(openSpy).toHaveBeenCalledWith(PRIVACY_URL);
  });

  it('shows which Terms of Use version was accepted, and when', async () => {
    const { renderer } = await render();
    const status = renderer.root.findByProps({
      testID: 'about-terms-status',
    }).props.children;
    expect(status).toContain('Version 1 · accepted ');
    expect(status).toContain(
      new Date(Date.UTC(2026, 9, 15)).toLocaleDateString(),
    );
  });

  it('hides the Community Guidelines link when no URL is configured', async () => {
    withGuidelinesUrl(null);
    const { renderer } = await render();

    expect(
      renderer.root.findAllByProps({ testID: 'about-community-guidelines' }),
    ).toHaveLength(0);
    expect(() =>
      renderer.root.findByProps({ testID: 'about-terms' }),
    ).not.toThrow();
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
