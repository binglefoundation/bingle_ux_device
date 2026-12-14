import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text, TouchableOpacity } from 'react-native';
import {
  NatIndicator,
  NOT_LISTENING_STATUS,
  connectionState,
  connectionAccessibilityLabel,
  natStatusAfterListening,
  type ConnectionInputs,
} from '../src/components/NatIndicator';
import {
  HelpCircleIcon,
  ShieldIcon,
  WifiOffIcon,
  ZapIcon,
} from '../src/components/Icons';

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

const GREEN = '#34C759';
const ORANGE = '#FF9500';
const RED = '#FF3B30';
const GREY = '#8E8E93';

const ICONS = [ZapIcon, ShieldIcon, WifiOffIcon, HelpCircleIcon];

// The value of the popover row with this label, or undefined when it is left out.
const rowValue = (inputs: ConnectionInputs, label: string) =>
  connectionState(inputs).rows.find(row => row.label === label)?.value;

// Issue #17: the icon shows reachability from the better family, the badge
// whether IPv6 works, and the popover the exact connectivity.
describe('connectionState', () => {
  describe('the icon table', () => {
    it.each<[string, ConnectionInputs]>([
      ['IPv4 FullCone', { natType: 'FullCone', natTypeV6: 'None' }],
      ['IPv6 Open', { natType: 'Restricted', natTypeV6: 'Open' }],
      [
        'IPv4 FullCone and IPv6 Open',
        { natType: 'FullCone', natTypeV6: 'Open' },
      ],
      [
        'IPv6 Open while IPv4 is Unknown',
        { natType: 'Unknown', natTypeV6: 'Open' },
      ],
      ['the IPv4 Open alias', { natType: 'Open', natTypeV6: 'None' }],
    ])('%s is Direct', (_name, inputs) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe('direct');
      expect(state.icon).toBe(ZapIcon);
      expect(state.colour).toBe(GREEN);
      expect(state.title).toBe('Direct connections');
    });

    // Symmetric is connected through relays, not a fault (bingle_ux_rn#251):
    // orange, never red.
    it.each<[string, ConnectionInputs]>([
      ['IPv4 Restricted', { natType: 'Restricted', natTypeV6: 'None' }],
      ['IPv4 Symmetric', { natType: 'Symmetric', natTypeV6: 'NoConnection' }],
      ['IPv4 Moderate (an older name)', { natType: 'Moderate' }],
      [
        'IPv6 OpenFirewalled',
        { natType: 'NoConnection', natTypeV6: 'OpenFirewalled' },
      ],
      [
        'IPv6 OpenFirewalled while IPv4 is Unknown',
        { natType: 'Unknown', natTypeV6: 'OpenFirewalled' },
      ],
    ])('%s is Relayed', (_name, inputs) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe('relayed');
      expect(state.icon).toBe(ShieldIcon);
      expect(state.colour).toBe(ORANGE);
      expect(state.title).toBe('Relayed connections');
    });

    it.each<[string, ConnectionInputs]>([
      ['IPv6 None', { natType: 'NoConnection', natTypeV6: 'None' }],
      [
        'IPv6 NoConnection',
        { natType: 'NoConnection', natTypeV6: 'NoConnection' },
      ],
    ])('IPv4 NoConnection with %s is No connection', (_name, inputs) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe('noConnection');
      expect(state.icon).toBe(WifiOffIcon);
      expect(state.colour).toBe(RED);
      expect(state.title).toBe('No connection');
    });

    it.each<[string, ConnectionInputs]>([
      ['both Unknown', { natType: 'Unknown', natTypeV6: 'Unknown' }],
      ['IPv4 Unknown, IPv6 None', { natType: 'Unknown', natTypeV6: 'None' }],
      [
        'IPv4 Unknown, IPv6 NoConnection',
        { natType: 'Unknown', natTypeV6: 'NoConnection' },
      ],
      [
        'IPv4 NoConnection, IPv6 Unknown',
        { natType: 'NoConnection', natTypeV6: 'Unknown' },
      ],
      ['every field missing', {}],
    ])('%s is Unknown', (_name, inputs) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe('unknown');
      expect(state.icon).toBe(HelpCircleIcon);
      expect(state.colour).toBe(GREY);
      expect(state.title).toBe('Checking network…');
    });
  });

  describe('the badge table', () => {
    it.each<[string, ConnectionInputs]>([
      [
        'IPv4 Symmetric + IPv6 Open',
        { natType: 'Symmetric', natTypeV6: 'Open' },
      ],
      [
        'IPv4 Restricted + IPv6 OpenFirewalled',
        { natType: 'Restricted', natTypeV6: 'OpenFirewalled' },
      ],
      [
        'IPv4 FullCone + IPv6 OpenFirewalled',
        { natType: 'FullCone', natTypeV6: 'OpenFirewalled' },
      ],
      [
        'IPv4 NoConnection + IPv6 OpenFirewalled',
        { natType: 'NoConnection', natTypeV6: 'OpenFirewalled' },
      ],
      [
        'NAT64 with IPv6 Open',
        { natType: 'Symmetric', natTypeV6: 'Open', ipv4ViaNat64: true },
      ],
      [
        'NAT64 with IPv6 still Unknown',
        { natType: 'Restricted', natTypeV6: 'Unknown', ipv4ViaNat64: true },
      ],
    ])('%s shows "6"', (_name, inputs) => {
      expect(connectionState(inputs).badge).toBe('6');
    });

    it.each<[string, ConnectionInputs]>([
      ['IPv4 FullCone + IPv6 None', { natType: 'FullCone', natTypeV6: 'None' }],
      [
        'IPv4 Restricted + IPv6 NoConnection',
        { natType: 'Restricted', natTypeV6: 'NoConnection' },
      ],
      [
        'IPv4 Symmetric + IPv6 Unknown',
        { natType: 'Symmetric', natTypeV6: 'Unknown' },
      ],
      ['IPv4 Restricted, IPv6 missing', { natType: 'Restricted' }],
    ])('%s shows "4"', (_name, inputs) => {
      expect(connectionState(inputs).badge).toBe('4');
    });

    it.each<[string, ConnectionInputs]>([
      ['no connection', { natType: 'NoConnection', natTypeV6: 'None' }],
      ['unknown', { natType: 'Unknown', natTypeV6: 'Unknown' }],
      ['unknown, with NAT64', { natType: 'Unknown', ipv4ViaNat64: true }],
    ])('%s has no badge', (_name, inputs) => {
      expect(connectionState(inputs).badge).toBeNull();
    });
  });

  describe('the acceptance cases', () => {
    it.each<[ConnectionInputs, string, string]>([
      [{ natType: 'Symmetric', natTypeV6: 'Open' }, 'direct', '6'],
      [{ natType: 'FullCone', natTypeV6: 'None' }, 'direct', '4'],
      [{ natType: 'Restricted', natTypeV6: 'OpenFirewalled' }, 'relayed', '6'],
      [
        { natType: 'NoConnection', natTypeV6: 'OpenFirewalled' },
        'relayed',
        '6',
      ],
    ])('%p is %s with "%s"', (inputs, kind, badge) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe(kind);
      expect(state.badge).toBe(badge);
    });

    it('an IPv6-only NAT64 network shows "6" and IPv4 through NAT64', () => {
      const inputs = {
        natType: 'Symmetric',
        natTypeV6: 'OpenFirewalled',
        ipFamilyInUse: 'V6',
        ipv4ViaNat64: true,
      };
      expect(connectionState(inputs).badge).toBe('6');
      expect(rowValue(inputs, 'IPv4')).toBe(
        'Through NAT64 (IPv6-only network)',
      );
    });
  });

  describe('the popover rows', () => {
    it('lists Status, IPv4, IPv6, In use and Details in order', () => {
      const state = connectionState({
        natType: 'Restricted',
        natTypeV6: 'Open',
        ipFamilyInUse: 'Both',
      });
      expect(state.rows.map(row => row.label)).toEqual([
        'Status',
        'IPv4',
        'IPv6',
        'In use',
        'Details',
      ]);
      expect(state.rows[0].value).toBe('Direct connections');
      expect(state.rows[4].multiline).toBe(true);
    });

    it.each([
      ['FullCone', 'Full cone'],
      ['Open', 'Full cone'],
      ['Restricted', 'Restricted cone'],
      ['Symmetric', 'Symmetric NAT'],
      ['NoConnection', 'No connection'],
      ['Unknown', 'Checking'],
    ])('IPv4 %s reads "%s"', (natType, text) => {
      expect(rowValue({ natType }, 'IPv4')).toBe(text);
    });

    it.each([
      ['Open', 'Direct (open)'],
      ['OpenFirewalled', 'Direct out only (firewall)'],
      ['None', 'No IPv6'],
      ['NoConnection', 'No connection'],
      ['Unknown', 'Checking'],
    ])('IPv6 %s reads "%s"', (natTypeV6, text) => {
      expect(rowValue({ natType: 'Unknown', natTypeV6 }, 'IPv6')).toBe(text);
    });

    it.each([
      ['V4', 'IPv4'],
      ['V6', 'IPv6'],
      ['Both', 'IPv4 and IPv6'],
    ])('In use %s reads "%s"', (ipFamilyInUse, text) => {
      expect(rowValue({ natType: 'Restricted', ipFamilyInUse }, 'In use')).toBe(
        text,
      );
    });

    it.each([['None'], [undefined]])(
      'leaves out In use when it is %p',
      ipFamilyInUse => {
        expect(
          rowValue({ natType: 'Restricted', ipFamilyInUse }, 'In use'),
        ).toBeUndefined();
      },
    );

    it('explains what each family means for messaging', () => {
      const details = rowValue(
        { natType: 'Restricted', natTypeV6: 'Open', ipFamilyInUse: 'Both' },
        'Details',
      );
      expect(details).toContain(
        'Other devices can reach you directly over IPv6. Over IPv4 your network needs a relay',
      );
    });

    it('leads an IPv4-only network with IPv4, then says there is no IPv6', () => {
      const details = rowValue(
        { natType: 'Symmetric', natTypeV6: 'None' },
        'Details',
      );
      expect(details).toContain('through relays');
      expect(details).toMatch(/Over IPv4 .*Your network has no IPv6\.$/);
    });

    it('says a firewalled IPv6 still connects out directly', () => {
      expect(
        rowValue(
          { natType: 'FullCone', natTypeV6: 'OpenFirewalled' },
          'Details',
        ),
      ).toContain('connect out directly');
    });

    it('says IPv4 goes through NAT64 on an IPv6-only network', () => {
      expect(
        rowValue(
          { natType: 'Symmetric', natTypeV6: 'Open', ipv4ViaNat64: true },
          'Details',
        ),
      ).toContain('IPv4 goes through NAT64');
    });

    it.each<[ConnectionInputs, string]>([
      [
        { natType: 'NoConnection', natTypeV6: 'None' },
        'Check your internet connection',
      ],
      [{ natType: 'Unknown' }, 'still being checked'],
    ])('explains %p', (inputs, text) => {
      expect(rowValue(inputs, 'Details')).toContain(text);
    });
  });

  describe('missing fields and unknown values', () => {
    it.each<[string, ConnectionInputs]>([
      ['all undefined', {}],
      [
        'all null',
        {
          natType: null,
          natTypeV6: null,
          ipFamilyInUse: null,
          ipv4ViaNat64: null,
        },
      ],
      [
        'unrecognised strings',
        {
          natType: 'Bogus',
          natTypeV6: 'Weird',
          ipFamilyInUse: 'V5',
          ipv4ViaNat64: 'yes' as unknown as boolean,
        },
      ],
    ])('%s fall back to Unknown without a badge', (_name, inputs) => {
      const state = connectionState(inputs);
      expect(state.kind).toBe('unknown');
      expect(state.badge).toBeNull();
      expect(rowValue(inputs, 'IPv4')).toBe('Checking');
      expect(rowValue(inputs, 'IPv6')).toBe('Checking');
      expect(rowValue(inputs, 'In use')).toBeUndefined();
    });

    it('reads an unknown IPv6 value as Unknown alongside a known IPv4', () => {
      const state = connectionState({
        natType: 'FullCone',
        natTypeV6: 'Bogus',
      });
      expect(state.kind).toBe('direct');
      expect(state.badge).toBe('4');
    });

    // The 'Open' alias for full cone is IPv4-only: IPv4 names never count
    // for IPv6, and the IPv6 'Open' never reaches the IPv4 row.
    it('keeps the IPv4 and IPv6 names apart', () => {
      expect(connectionState({ natTypeV6: 'FullCone' }).kind).toBe('unknown');
      expect(rowValue({ natType: 'Unknown', natTypeV6: 'Open' }, 'IPv4')).toBe(
        'Checking',
      );
    });
  });
});

describe('connectionAccessibilityLabel', () => {
  it.each<[ConnectionInputs, string]>([
    [
      { natType: 'Restricted', natTypeV6: 'OpenFirewalled' },
      'Relayed connections, IPv6',
    ],
    [{ natType: 'FullCone', natTypeV6: 'None' }, 'Direct connections, IPv4'],
    [{ natType: 'NoConnection', natTypeV6: 'None' }, 'No connection'],
    [{}, 'Checking network…'],
  ])('labels %p "%s"', (inputs, label) => {
    expect(connectionAccessibilityLabel(connectionState(inputs))).toBe(label);
  });
});

describe('natStatusAfterListening', () => {
  const previous = {
    nat_type: 'Restricted',
    nat_type_v6: 'Open',
    ip_family_in_use: 'Both',
    ipv4_via_nat64: false,
  };

  it('is no connection on both families when listening stops', () => {
    expect(
      natStatusAfterListening(previous, {
        listening: false,
        nat_type: 'Unknown',
        nat_type_v6: 'Unknown',
      }),
    ).toEqual(NOT_LISTENING_STATUS);
    expect(
      connectionState({ natType: 'NoConnection', natTypeV6: 'NoConnection' })
        .kind,
    ).toBe('noConnection');
  });

  it('takes the fields the event carries', () => {
    expect(
      natStatusAfterListening(previous, {
        listening: true,
        nat_type: 'Symmetric',
        nat_type_v6: 'OpenFirewalled',
        ip_family_in_use: 'V6',
        ipv4_via_nat64: true,
      }),
    ).toEqual({
      nat_type: 'Symmetric',
      nat_type_v6: 'OpenFirewalled',
      ip_family_in_use: 'V6',
      ipv4_via_nat64: true,
    });
  });

  it('keeps the previous value of a field an older engine leaves out', () => {
    expect(
      natStatusAfterListening(previous, { listening: true, nat_type: '' }),
    ).toEqual(previous);
  });
});

describe('NatIndicator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const render = (element: React.ReactElement) => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(element);
    });
    return testRenderer!;
  };

  const trigger = (testRenderer: ReactTestRenderer.ReactTestRenderer) => {
    const found = testRenderer.root
      .findAllByType(TouchableOpacity)
      .find(node => node.props.style === 'container');
    if (!found) {
      throw new Error('NAT indicator trigger not found');
    }
    return found;
  };

  const open = (testRenderer: ReactTestRenderer.ReactTestRenderer) => {
    ReactTestRenderer.act(() => {
      trigger(testRenderer).props.onPress({
        nativeEvent: { pageX: 320, pageY: 40 },
      });
    });
  };

  const renderedText = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root
      .findAllByType(Text)
      .map(node =>
        Array.isArray(node.props.children)
          ? node.props.children.join('')
          : node.props.children,
      )
      .join(' ');

  const badgeText = (testRenderer: ReactTestRenderer.ReactTestRenderer) => {
    const badges = testRenderer.root.findAll(
      node => node.props.testID === 'nat-indicator-badge',
    );
    return badges.length > 0 ? badges[0].findByType(Text).props.children : null;
  };

  it('shows connection info in InfoBox on press and does not use Alert', () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    const testRenderer = render(
      <NatIndicator
        natType="Restricted"
        natTypeV6="Open"
        ipFamilyInUse="Both"
        ipv4ViaNat64={false}
      />,
    );
    open(testRenderer);

    const text = renderedText(testRenderer);
    expect(text).toContain('Status:');
    expect(text).toContain('Direct connections');
    expect(text).toContain('IPv4:');
    expect(text).toContain('Restricted cone');
    expect(text).toContain('IPv6:');
    expect(text).toContain('Direct (open)');
    expect(text).toContain('In use:');
    expect(text).toContain('IPv4 and IPv6');
    expect(text).toContain('Details:');
    expect(text).toContain('Other devices can reach you directly over IPv6.');
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('leaves out the In use row when no family is in use', () => {
    const testRenderer = render(
      <NatIndicator
        natType="NoConnection"
        natTypeV6="None"
        ipFamilyInUse="None"
      />,
    );
    open(testRenderer);

    const text = renderedText(testRenderer);
    expect(text).toContain('No IPv6');
    expect(text).not.toContain('In use:');
  });

  it('shows IPv4 through NAT64 in the popover', () => {
    const testRenderer = render(
      <NatIndicator
        natType="Symmetric"
        natTypeV6="Open"
        ipFamilyInUse="V6"
        ipv4ViaNat64
      />,
    );
    open(testRenderer);

    expect(renderedText(testRenderer)).toContain(
      'Through NAT64 (IPv6-only network)',
    );
    expect(badgeText(testRenderer)).toBe('6');
  });

  it('dismisses InfoBox when tapping inside the popover body', () => {
    const testRenderer = render(<NatIndicator natType="NoConnection" />);
    open(testRenderer);

    const popover = testRenderer.root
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

    const text = renderedText(testRenderer);
    expect(text).not.toContain('Status:');
    expect(text).not.toContain('Check your internet connection');
  });

  it.each<
    [
      string,
      ConnectionInputs & { natType: string },
      React.ComponentType<any>,
      string,
      string,
      string | null,
      string,
    ]
  >([
    [
      'Direct over IPv6',
      { natType: 'Symmetric', natTypeV6: 'Open' },
      ZapIcon,
      GREEN,
      'Direct connections',
      '6',
      'Direct connections, IPv6',
    ],
    [
      'Direct over IPv4 only',
      { natType: 'FullCone', natTypeV6: 'None' },
      ZapIcon,
      GREEN,
      'Direct connections',
      '4',
      'Direct connections, IPv4',
    ],
    [
      'Relayed with a firewalled IPv6',
      { natType: 'Restricted', natTypeV6: 'OpenFirewalled' },
      ShieldIcon,
      ORANGE,
      'Relayed connections',
      '6',
      'Relayed connections, IPv6',
    ],
    [
      'Relayed, Symmetric over IPv4 only',
      { natType: 'Symmetric', natTypeV6: 'NoConnection' },
      ShieldIcon,
      ORANGE,
      'Relayed connections',
      '4',
      'Relayed connections, IPv4',
    ],
    [
      'No connection',
      { natType: 'NoConnection', natTypeV6: 'NoConnection' },
      WifiOffIcon,
      RED,
      'No connection',
      null,
      'No connection',
    ],
    [
      'Unknown',
      { natType: 'Unknown' },
      HelpCircleIcon,
      GREY,
      'Checking network…',
      null,
      'Checking network…',
    ],
  ])(
    'renders %s with its icon, colour, title, badge and label',
    (_name, inputs, icon, colour, title, badge, label) => {
      const testRenderer = render(<NatIndicator {...inputs} />);

      const shown = testRenderer.root.findByType(icon);
      expect(shown.props.color).toBe(colour);
      for (const other of ICONS.filter(candidate => candidate !== icon)) {
        expect(testRenderer.root.findAllByType(other)).toHaveLength(0);
      }
      expect(badgeText(testRenderer)).toBe(badge);
      expect(trigger(testRenderer).props.accessibilityLabel).toBe(label);

      open(testRenderer);
      expect(renderedText(testRenderer)).toContain(title);
    },
  );

  it('renders without crashing when the IPv6 fields are missing or unknown', () => {
    const testRenderer = render(
      <NatIndicator
        natType="Bogus"
        natTypeV6={'Weird' as string}
        ipFamilyInUse={undefined}
        ipv4ViaNat64={undefined}
      />,
    );
    expect(testRenderer.root.findAllByType(HelpCircleIcon)).toHaveLength(1);
    expect(badgeText(testRenderer)).toBeNull();
  });
});
