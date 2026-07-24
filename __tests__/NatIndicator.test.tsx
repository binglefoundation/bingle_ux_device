import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TouchableOpacity } from 'react-native';
import { NatIndicator } from '../src/components/NatIndicator';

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

describe('NatIndicator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows connection info in InfoBox on press and does not use Alert', () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(
        <NatIndicator natType="FullCone" />,
      );
    });

    const trigger = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.style === 'container');

    if (!trigger) {
      throw new Error('NAT indicator trigger not found');
    }

    ReactTestRenderer.act(() => {
      trigger.props.onPress({ nativeEvent: { pageX: 320, pageY: 40 } });
    });

    const renderedText = testRenderer!.root
      .findAllByType(Text)
      .map(node =>
        Array.isArray(node.props.children)
          ? node.props.children.join('')
          : node.props.children,
      )
      .join(' ');

    expect(renderedText).toContain('Status:');
    expect(renderedText).toContain('Full Cone NAT or Direct connection');
    expect(renderedText).toContain('Details:');
    expect(renderedText).toContain(
      'Your network allows direct peer-to-peer connections.',
    );
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('dismisses InfoBox when tapping inside the popover body', () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(
        <NatIndicator natType="NoConnection" />,
      );
    });

    const trigger = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.style === 'container');

    if (!trigger) {
      throw new Error('NAT indicator trigger not found');
    }

    ReactTestRenderer.act(() => {
      trigger.props.onPress({ nativeEvent: { pageX: 320, pageY: 40 } });
    });

    const popover = testRenderer!.root
      .findAllByType(TouchableOpacity)
      .find(
        node =>
          Array.isArray(node.props.style) &&
          node.props.style.includes('metadataPopover'),
      );

    if (!popover) {
      throw new Error('InfoBox popover not found');
    }

    ReactTestRenderer.act(() => {
      popover.props.onPress();
    });

    const renderedText = testRenderer!.root
      .findAllByType(Text)
      .map(node =>
        Array.isArray(node.props.children)
          ? node.props.children.join('')
          : node.props.children,
      )
      .join(' ');

    expect(renderedText).not.toContain('No Connection');
    expect(renderedText).not.toContain(
      'No connection to the Bingle network detected.',
    );
  });
});
