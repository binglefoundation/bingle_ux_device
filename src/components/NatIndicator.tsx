import React, { useCallback, useMemo, useState } from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ZapIcon,
  ShieldIcon,
  WifiOffIcon,
  HelpCircleIcon,
  type IconProps,
} from './Icons';
import {
  InfoBox,
  computeMetadataPopoverLayout,
  type MetadataRow,
} from './InfoBox';
import styles from './NatIndicator.scss';
import { APP_NAME } from '../branding';
import type { ListeningEvent, NatStatus } from '../api/client';

// The connection indicator (issue #17): the icon shows how reachable the device
// is, from the better of its two IP families, a "4" or "6" badge shows whether
// it has IPv6, and the popover gives the exact connectivity of each family.

type Ipv4Nat =
  'Unknown' | 'NoConnection' | 'Symmetric' | 'Restricted' | 'FullCone';
type Ipv6Nat = 'Unknown' | 'None' | 'NoConnection' | 'OpenFirewalled' | 'Open';
type IpFamilyInUse = 'None' | 'V4' | 'V6' | 'Both';

export type ConnectionKind = 'direct' | 'relayed' | 'noConnection' | 'unknown';
export type ConnectionBadge = '4' | '6' | null;

export interface ConnectionState {
  kind: ConnectionKind;
  icon: React.ComponentType<IconProps>;
  colour: string;
  title: string;
  badge: ConnectionBadge;
  rows: MetadataRow[];
}

export interface ConnectionInputs {
  natType?: string | null;
  natTypeV6?: string | null;
  ipFamilyInUse?: string | null;
  ipv4ViaNat64?: boolean | null;
}

export const CONNECTION_COLOURS = {
  green: '#34C759', // iOS green
  orange: '#FF9500', // iOS orange
  red: '#FF3B30', // iOS red
  grey: '#8E8E93', // iOS grey
} as const;

// The IPv4 NAT type. 'Open' is an older name for full cone and 'Moderate' for
// restricted cone; both aliases apply to IPv4 only, as the IPv6 'Open' means
// something else. Anything unrecognised, or missing, is Unknown.
const normaliseIpv4 = (value: string | null | undefined): Ipv4Nat => {
  switch (value) {
    case 'FullCone':
    case 'Open':
      return 'FullCone';
    case 'Restricted':
    case 'Moderate':
      return 'Restricted';
    case 'Symmetric':
    case 'NoConnection':
      return value;
    default:
      return 'Unknown';
  }
};

// The IPv6 reachability, from react-native-bingle-jsi 0.4.2. Missing (an older
// engine) or unrecognised is Unknown.
const normaliseIpv6 = (value: string | null | undefined): Ipv6Nat => {
  switch (value) {
    case 'None':
    case 'NoConnection':
    case 'OpenFirewalled':
    case 'Open':
      return value;
    default:
      return 'Unknown';
  }
};

const normaliseFamily = (value: string | null | undefined): IpFamilyInUse => {
  switch (value) {
    case 'V4':
    case 'V6':
    case 'Both':
      return value;
    default:
      return 'None';
  }
};

const ipv4Connected = (v4: Ipv4Nat) =>
  v4 === 'FullCone' || v4 === 'Restricted' || v4 === 'Symmetric';

/** True when IPv6 works: `nat_type_v6` is `Open` or `OpenFirewalled`. */
export const ipv6Connected = (natTypeV6: string | null | undefined) => {
  const v6 = normaliseIpv6(natTypeV6);
  return v6 === 'Open' || v6 === 'OpenFirewalled';
};

const IPV4_ROW: Record<Ipv4Nat, string> = {
  FullCone: 'Full cone',
  Restricted: 'Restricted cone',
  Symmetric: 'Symmetric NAT',
  NoConnection: 'No connection',
  Unknown: 'Checking',
};

const IPV6_ROW: Record<Ipv6Nat, string> = {
  Open: 'Direct (open)',
  OpenFirewalled: 'Direct out only (firewall)',
  None: 'No IPv6',
  NoConnection: 'No connection',
  Unknown: 'Checking',
};

const IN_USE_ROW: Record<IpFamilyInUse, string | null> = {
  V4: 'IPv4',
  V6: 'IPv6',
  Both: 'IPv4 and IPv6',
  None: null,
};

const NAT64_ROW = 'Through NAT64 (IPv6-only network)';

const IPV4_DETAIL: Record<Ipv4Nat, string> = {
  FullCone: 'Other devices can reach you directly over IPv4.',
  Restricted:
    'Over IPv4 your network needs a relay: it lets in only replies to devices you have contacted.',
  Symmetric:
    'Over IPv4 your network needs a relay: it gives each connection its own address.',
  NoConnection: 'IPv4 has no connection.',
  Unknown: 'IPv4 is still being checked.',
};

const IPV6_DETAIL: Record<Ipv6Nat, string> = {
  Open: 'Other devices can reach you directly over IPv6.',
  OpenFirewalled:
    'Over IPv6 a firewall blocks incoming connections, so messages to you come through a relay, but you can connect out directly.',
  None: 'Your network has no IPv6.',
  NoConnection: 'IPv6 has no connection.',
  Unknown: 'IPv6 is still being checked.',
};

const NAT64_DETAIL = 'IPv4 goes through NAT64, as this network is IPv6-only.';

// How much a family's sentence matters, so the details lead with the family
// that reaches other devices best: direct, then relayed, then the rest.
const ipv4Rank = (v4: Ipv4Nat, nat64: boolean) =>
  nat64 ? 1 : v4 === 'FullCone' ? 0 : ipv4Connected(v4) ? 1 : 2;
const ipv6Rank = (v6: Ipv6Nat) =>
  v6 === 'Open' ? 0 : v6 === 'OpenFirewalled' ? 1 : 2;

const detailsFor = (
  kind: ConnectionKind,
  v4: Ipv4Nat,
  v6: Ipv6Nat,
  nat64: boolean,
): string => {
  if (kind === 'noConnection') {
    return 'No connection to the Bingle network. Check your internet connection.';
  }
  if (kind === 'unknown') {
    return 'The network is still being checked. This may take a few moments after the app starts.';
  }
  const lead =
    kind === 'direct'
      ? `${APP_NAME} can exchange messages directly with other devices.`
      : `${APP_NAME} still works: it sends and receives your messages through relays.`;
  // IPv6 first when the two families rank the same.
  const families = [
    { rank: ipv6Rank(v6), text: IPV6_DETAIL[v6] },
    { rank: ipv4Rank(v4, nat64), text: nat64 ? NAT64_DETAIL : IPV4_DETAIL[v4] },
  ].sort((a, b) => a.rank - b.rank);
  return [lead, ...families.map(family => family.text)].join(' ');
};

/**
 * The connection indicator's state from what the engine reports: the icon,
 * its colour and title, the "4" or "6" badge, and the popover rows. Missing
 * fields (an older engine) and unrecognised values read as Unknown (or false
 * for `ipv4ViaNat64`).
 */
export const connectionState = ({
  natType,
  natTypeV6,
  ipFamilyInUse,
  ipv4ViaNat64,
}: ConnectionInputs): ConnectionState => {
  const v4 = normaliseIpv4(natType);
  const v6 = normaliseIpv6(natTypeV6);
  const family = normaliseFamily(ipFamilyInUse);
  const nat64 = ipv4ViaNat64 === true;

  let kind: ConnectionKind;
  let icon: React.ComponentType<IconProps>;
  let colour: string;
  let title: string;
  if (v4 === 'FullCone' || v6 === 'Open') {
    kind = 'direct';
    icon = ZapIcon;
    colour = CONNECTION_COLOURS.green;
    title = 'Direct connections';
  } else if (ipv4Connected(v4) || ipv6Connected(v6)) {
    // Symmetric is connected through relays, not a fault (bingle_ux_rn#251),
    // so it is orange, never red.
    kind = 'relayed';
    icon = ShieldIcon;
    colour = CONNECTION_COLOURS.orange;
    title = 'Relayed connections';
  } else if (
    v4 === 'NoConnection' &&
    (v6 === 'None' || v6 === 'NoConnection')
  ) {
    kind = 'noConnection';
    icon = WifiOffIcon;
    colour = CONNECTION_COLOURS.red;
    title = 'No connection';
  } else {
    kind = 'unknown';
    icon = HelpCircleIcon;
    colour = CONNECTION_COLOURS.grey;
    title = 'Checking network…';
  }

  // "6" when IPv6 works, or IPv4 is reached only through NAT64 (an IPv6-only
  // network); "4" when only IPv4 works; none while there is no connection or
  // the check is still running.
  let badge: ConnectionBadge = null;
  if (kind === 'direct' || kind === 'relayed') {
    badge = ipv6Connected(v6) || nat64 ? '6' : '4';
  }

  const rows: MetadataRow[] = [
    { label: 'Status', value: title },
    { label: 'IPv4', value: nat64 ? NAT64_ROW : IPV4_ROW[v4] },
    { label: 'IPv6', value: IPV6_ROW[v6] },
  ];
  const inUse = IN_USE_ROW[family];
  if (inUse) {
    rows.push({ label: 'In use', value: inUse });
  }
  rows.push({
    label: 'Details',
    value: detailsFor(kind, v4, v6, nat64),
    multiline: true,
  });

  return { kind, icon, colour, title, badge, rows };
};

/** The indicator's spoken label: the title, then the family the badge shows. */
export const connectionAccessibilityLabel = ({
  title,
  badge,
}: Pick<ConnectionState, 'title' | 'badge'>) =>
  badge ? `${title}, IPv${badge}` : title;

/** What the engine reports once it stops listening: no connection on either family. */
export const NOT_LISTENING_STATUS: Readonly<NatStatus> = Object.freeze({
  nat_type: 'NoConnection',
  nat_type_v6: 'NoConnection',
  ip_family_in_use: 'None',
  ipv4_via_nat64: false,
});

/**
 * The status after an `onListening` event: no connection when it stopped
 * listening; otherwise each field the event carries, keeping the previous value
 * of any it leaves out.
 */
export const natStatusAfterListening = (
  previous: NatStatus,
  event: ListeningEvent,
): NatStatus => {
  if (!event?.listening) {
    return NOT_LISTENING_STATUS;
  }
  return {
    nat_type: event.nat_type || previous.nat_type,
    nat_type_v6: event.nat_type_v6 ?? previous.nat_type_v6,
    ip_family_in_use: event.ip_family_in_use ?? previous.ip_family_in_use,
    ipv4_via_nat64: event.ipv4_via_nat64 ?? previous.ipv4_via_nat64,
  };
};

interface IndicatorIconProps {
  icon: React.ComponentType<IconProps>;
  size: number;
  colour: string;
  badge: ConnectionBadge;
}

// The state's icon, with the "4" or "6" badge on its corner when there is one.
const IndicatorIcon = ({
  icon: Icon,
  size,
  colour,
  badge,
}: IndicatorIconProps) => (
  <View style={styles.iconWrapper}>
    <Icon size={size} color={colour} />
    {badge ? (
      <View
        style={[styles.badge, { backgroundColor: colour }]}
        testID="nat-indicator-badge"
      >
        <Text style={styles.badgeText}>{badge}</Text>
      </View>
    ) : null}
  </View>
);

export interface NatIndicatorProps extends ConnectionInputs {
  natType: string;
  size?: number;
}

export const NatIndicator = ({
  natType,
  natTypeV6,
  ipFamilyInUse,
  ipv4ViaNat64,
  size = 24,
}: NatIndicatorProps) => {
  const [isInfoVisible, setIsInfoVisible] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState({ top: 0, left: 0 });

  const state = useMemo(
    () => connectionState({ natType, natTypeV6, ipFamilyInUse, ipv4ViaNat64 }),
    [natType, natTypeV6, ipFamilyInUse, ipv4ViaNat64],
  );
  const { rows } = state;

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      const { width, height } = Dimensions.get('window');
      const estimatedRowCount = rows.reduce(
        (count, row) => count + (row.multiline ? 3 : 1),
        0,
      );

      const { top, left } = computeMetadataPopoverLayout({
        anchorX: event.nativeEvent.pageX,
        anchorY: event.nativeEvent.pageY,
        isSentMessage: true,
        rowCount: estimatedRowCount,
        viewportWidth: width,
        viewportHeight: height,
        topInset: 0,
      });

      setPopoverPosition({ top, left });
      setIsInfoVisible(true);
    },
    [rows],
  );

  const handleDismiss = useCallback(() => {
    setIsInfoVisible(false);
  }, []);

  return (
    <>
      <TouchableOpacity
        onLongPress={handlePress}
        onPress={handlePress}
        style={styles.container}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={connectionAccessibilityLabel(state)}
      >
        <IndicatorIcon
          icon={state.icon}
          size={size}
          colour={state.colour}
          badge={state.badge}
        />
      </TouchableOpacity>

      <InfoBox
        visible={isInfoVisible}
        rows={rows}
        top={popoverPosition.top}
        left={popoverPosition.left}
        onDismiss={handleDismiss}
      />
    </>
  );
};
