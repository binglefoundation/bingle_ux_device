import React from 'react';
import { Alert, TouchableOpacity, StyleSheet, View } from 'react-native';
import { ZapIcon, ShieldIcon, WifiOffIcon, HelpCircleIcon } from './Icons';

export interface NatIndicatorProps {
  natType: string;
  size?: number;
}

export const NatIndicator = ({ natType, size = 24 }: NatIndicatorProps) => {
  let Icon = HelpCircleIcon;
  let color = '#8E8E93';
  let title = 'NAT Status: Unknown';
  let message = 'NAT status is still being determined. This may take a few moments after starting the app.';

  switch (natType) {
    case 'FullCone':
    case 'Open':
      Icon = ZapIcon;
      color = '#34C759'; // iOS Green
      title = 'Full Cone NAT or Direct connection';
      message = 'Your network allows direct peer-to-peer connections. Bingle will work optimally for fast, secure messaging.';
      break;
    case 'Restricted':
    case 'Moderate':
      Icon = ShieldIcon;
      color = '#FF9500'; // iOS Orange
      title = 'Restricted Cone NAT';
      message = 'An external host can send a packet to your device only if another device has previously sent a packet to that IP address. Bingle will still work using relayed operation';
      break;
    case 'Symmetric':
      Icon = WifiOffIcon;
      color = '#FF3B30'; // iOS Red
      title = 'Symmetric NAT';
      message = 'Unique mappings are created for each unique destination IP/Port. If your device sends a packet to a different destination, a different mapping is used.  Bingle will still work using relayed operation';
      break;
    case 'NoConnection':
      Icon = WifiOffIcon;
      color = '#FF3B30'; // iOS Red
      title = 'No Connection';
      message = 'No connection to the Bingle network detected. Please check your internet connection.';
      break;
  }

  const handleLongPress = () => {
    Alert.alert(title, message, [{ text: 'OK' }]);
  };

  return (
    <TouchableOpacity 
      onLongPress={handleLongPress} 
      onPress={handleLongPress} // Also show on short press as it's an "indicator" icon
      style={styles.container}
      activeOpacity={0.7}
    >
      <Icon size={size} color={color} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
