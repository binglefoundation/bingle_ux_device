import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { InfoBox } from '../src/components/InfoBox';

jest.mock('react-native/Libraries/Modal/Modal', () => {
  const ReactActual = require('react');

  return {
    __esModule: true,
    default: ({
      children,
      visible,
    }: {
      children?: React.ReactNode;
      visible?: boolean;
    }) =>
      visible
        ? ReactActual.createElement(ReactActual.Fragment, null, children)
        : null,
  };
});

describe('InfoBox', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('copies the full id without dismissing the info box', () => {
    const onDismiss = jest.fn();
    const fullId = 'SOME_VERY_LONG_FULL_ALGO_ID_1234567890';

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(
        <InfoBox
          visible
          rows={[{ label: 'Id', value: fullId, copyable: true }]}
          top={100}
          left={20}
          onDismiss={onDismiss}
        />,
      );
    });

    const copyButton = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.style === 'metadataCopyButton');

    if (!copyButton) {
      throw new Error('Copy button not found');
    }

    ReactTestRenderer.act(() => {
      copyButton.props.onPress();
    });

    expect(Clipboard.setString).toHaveBeenCalledWith(fullId);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('dismisses when tapping elsewhere in the info box', () => {
    const onDismiss = jest.fn();

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(
        <InfoBox
          visible
          rows={[{ label: 'Id', value: 'ID', copyable: true }]}
          top={100}
          left={20}
          onDismiss={onDismiss}
        />,
      );
    });

    const popover = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          Array.isArray(node.props.style) &&
          node.props.style.includes('metadataPopover'),
      );

    if (!popover) {
      throw new Error('Metadata popover not found');
    }

    ReactTestRenderer.act(() => {
      popover.props.onPress();
    });

    expect(onDismiss).toHaveBeenCalled();
  });
});
