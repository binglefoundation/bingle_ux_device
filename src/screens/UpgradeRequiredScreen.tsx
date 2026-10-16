import React from 'react';
import { View, Text, Platform } from 'react-native';
import { ArrowUpCircle } from 'lucide-react-native';
import styles from './UpgradeRequiredScreen.scss';
import { APP_NAME } from '../branding';

const storeName = Platform.select({
  ios: 'the App Store',
  android: 'Google Play',
  default: 'your app store',
});

const UpgradeRequiredScreen: React.FC = () => {
  return (
    <View style={styles.container}>
      <ArrowUpCircle size={80} color="#8E8E93" style={styles.icon} />
      <Text style={styles.title}>Update Required</Text>
      <Text style={styles.message}>
        This version of {APP_NAME} is out of date and can no longer be used.
        Please update to the latest version from {storeName} to continue.
      </Text>
      {__DEV__ && (
        <Text style={styles.devMessage}>
          (Developer build detected) you should probably checkout and redeploy
          the latest bingle_ux_rn or else (maybe) update the app_id in the
          nodefile.
        </Text>
      )}
    </View>
  );
};

export default UpgradeRequiredScreen;
