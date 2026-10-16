import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import UpgradeRequiredScreen from '../src/screens/UpgradeRequiredScreen';

// A rebranded build (issue #46) shows its own app name in the UI strings.
jest.mock('../src/branding', () => ({ APP_NAME: 'Bingler' }));

describe('branded screens', () => {
  it('names the app from the build-time branding', async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<UpgradeRequiredScreen />);
    });
    const text = renderer!.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join('');
    expect(text).toContain('This version of Bingler is out of date');
  });
});
