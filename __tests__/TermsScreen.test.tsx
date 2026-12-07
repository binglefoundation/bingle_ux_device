// The Terms of Use screen (issue bingle_ux_rn#35): the first-run gate saves acceptance
// before letting the user in; the About entry is read-only.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import TermsScreen from '../src/screens/TermsScreen';
import * as terms from '../src/api/terms';
import { TERMS_VERSION } from '../src/legal/terms';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const allText = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root
    .findAllByType(Text)
    .map(node => node.props.children)
    .flat()
    .join(' ');

describe('TermsScreen', () => {
  afterEach(() => jest.restoreAllMocks());

  it('saves acceptance, then lets the user in', async () => {
    jest.spyOn(terms, 'saveTermsAcceptance').mockResolvedValue(undefined);
    const onAccepted = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <TermsScreen onAccepted={onAccepted} />,
      );
    });

    const text = allText(renderer!);
    expect(text).toContain('Zero tolerance');
    expect(text).toContain('is a breach of these terms');
    expect(text).toContain(`Version ${TERMS_VERSION}`);
    // A gate has no way out other than agreeing.
    expect(
      renderer!.root.findAllByProps({ testID: 'terms-close-button' }),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      await renderer!.root
        .findByProps({ testID: 'terms-agree-button' })
        .props.onPress();
    });

    expect(terms.saveTermsAcceptance).toHaveBeenCalledTimes(1);
    expect(onAccepted).toHaveBeenCalledTimes(1);
  });

  it('stays on the gate when acceptance cannot be saved', async () => {
    jest
      .spyOn(terms, 'saveTermsAcceptance')
      .mockRejectedValue(new Error('disk full'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const onAccepted = jest.fn();
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <TermsScreen onAccepted={onAccepted} />,
      );
    });

    await ReactTestRenderer.act(async () => {
      await renderer!.root
        .findByProps({ testID: 'terms-agree-button' })
        .props.onPress();
    });

    expect(onAccepted).not.toHaveBeenCalled();
    expect(
      renderer!.root.findByProps({ testID: 'terms-error' }).props.children,
    ).toBe('Could not save your acceptance. Please try again.');
  });

  it('is read-only from About', async () => {
    const navigation = { goBack: jest.fn() };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <TermsScreen navigation={navigation} />,
      );
    });

    expect(
      renderer!.root.findAllByProps({ testID: 'terms-agree-button' }),
    ).toHaveLength(0);
    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'terms-close-button' })
        .props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});
