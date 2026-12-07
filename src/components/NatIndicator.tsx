import React, { useCallback, useMemo, useState } from 'react';
import {
  Dimensions,
  GestureResponderEvent,
  TouchableOpacity,
} from 'react-native';
import { ZapIcon, ShieldIcon, WifiOffIcon, HelpCircleIcon } from './Icons';
import {
  InfoBox,
  computeMetadataPopoverLayout,
  type MetadataRow,
} from './InfoBox';
import styles from './NatIndicator.scss';
import { APP_NAME } from '../branding';

export interface NatIndicatorProps {
  natType: string;
  size?: number;
}

export const NatIndicator = ({ natType, size = 24 }: NatIndicatorProps) => {
  const [isInfoVisible, setIsInfoVisible] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState({ top: 0, left: 0 });

  let Icon = HelpCircleIcon;
  let color = '#8E8E93';
  let title = 'NAT Status: Unknown';
  let message =
    'NAT status is still being determined. This may take a few moments after starting the app.';

  switch (natType) {
    case 'FullCone':
    case 'Open':
      Icon = ZapIcon;
      color = '#34C759'; // iOS Green
      title = 'Full Cone NAT or Direct connection';
      message = `Your network allows direct peer-to-peer connections. ${APP_NAME} will work optimally for fast, secure messaging.`;
      break;
    case 'Restricted':
    case 'Moderate':
      Icon = ShieldIcon;
      color = '#FF9500'; // iOS Orange
      title = 'Restricted Cone NAT';
      message = `An external host can send a packet to your device only if another device has previously sent a packet to that IP address. ${APP_NAME} will still work using relayed operation`;
      break;
    // Connected, but reachable only through relays (bingle_ux_rn#251): common on mobile networks and
    // IPv6-only (NAT64) networks. Not a fault, so not the red no-connection icon.
    case 'Symmetric':
      Icon = ShieldIcon;
      color = '#FF9500'; // iOS Orange
      title = 'Symmetric NAT';
      message = `Your network gives each connection its own address, so other devices can't reach yours directly. ${APP_NAME} sends and receives your messages through relays instead.`;
      break;
    case 'NoConnection':
      Icon = WifiOffIcon;
      color = '#FF3B30'; // iOS Red
      title = 'No Connection';
      message =
        'No connection to the Bingle network detected. Please check your internet connection.';
      break;
  }

  const rows = useMemo<MetadataRow[]>(
    () => [
      { label: 'Status', value: title },
      { label: 'Details', value: message, multiline: true },
    ],
    [title, message],
  );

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
      >
        <Icon size={size} color={color} />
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
