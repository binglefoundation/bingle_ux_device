import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TouchableOpacity } from 'react-native';
import { NatIndicator } from '../src/components/NatIndicator';
import { ShieldIcon, WifiOffIcon } from '../src/components/Icons';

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

  // Symmetric is connected through relays, not a fault (bingle_ux_rn#251): the orange shield, never the red
  // no-connection icon.
  it.each([
    [
      'Restricted',
      ShieldIcon,
      '#FF9500',
      'Restricted Cone NAT',
      'relayed operation',
    ],
    [
      'Symmetric',
      ShieldIcon,
      '#FF9500',
      'Symmetric NAT',
      'through relays instead',
    ],
    [
      'NoConnection',
      WifiOffIcon,
      '#FF3B30',
      'No Connection',
      'check your internet connection',
    ],
  ])(
    'shows %s with its icon, colour and text',
    (natType, icon, color, title, detail) => {
      let testRenderer: ReactTestRenderer.ReactTestRenderer;
      ReactTestRenderer.act(() => {
        testRenderer = ReactTestRenderer.create(
          <NatIndicator natType={natType} />,
        );
      });

      const shown = testRenderer!.root.findByType(icon);
      expect(shown.props.color).toBe(color);
      const other = icon === ShieldIcon ? WifiOffIcon : ShieldIcon;
      expect(testRenderer!.root.findAllByType(other)).toHaveLength(0);

      const trigger = testRenderer!.root
        .findAllByType(TouchableOpacity)
        .find(node => node.props.style === 'container');
      ReactTestRenderer.act(() => {
        trigger!.props.onPress({ nativeEvent: { pageX: 320, pageY: 40 } });
      });
      const renderedText = testRenderer!.root
        .findAllByType(Text)
        .map(node =>
          Array.isArray(node.props.children)
            ? node.props.children.join('')
            : node.props.children,
        )
        .join(' ');
      expect(renderedText).toContain(title);
      expect(renderedText).toContain(detail);
    },
  );
});
