import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { WifiOff } from 'lucide-react-native';
import { client } from '../api/client';
import { BLOCKCHAIN_RETRY_INTERVAL } from '../constants';
import styles from './BlockchainErrorScreen.scss';
import { APP_NAME } from '../branding';

interface Props {
  onRecovered: () => void;
}

const BlockchainErrorScreen: React.FC<Props> = ({ onRecovered }) => {
  useEffect(() => {
    const checkConnection = async () => {
      try {
        const { status } = await client.getKeypairStatus();
        if (status !== 'NO_BLOCKCHAIN') {
          onRecovered();
        }
      } catch (error: any) {
        // If it's still a NoBlockchain error, we just wait for next retry.
        // If it's a different error, we keep waiting because we are specifically
        // in the Blockchain error recovery flow.
        if (!error?.message?.includes('NoBlockchain')) {
          // Unexpected error during retry, but we'll try again.
          console.error('Error during blockchain retry:', error);
        }
      }
    };

    const interval = setInterval(checkConnection, BLOCKCHAIN_RETRY_INTERVAL);
    return () => clearInterval(interval);
  }, [onRecovered]);

  return (
    <View style={styles.container}>
      <WifiOff size={80} color="#8E8E93" style={styles.icon} />
      <Text style={styles.title}>Blockchain Connection Error</Text>
      <Text style={styles.message}>
        {APP_NAME} requires a connection to the blockchain to verify your
        account. Please check your internet connection and try again.
      </Text>
      <View style={styles.retryContainer}>
        <ActivityIndicator size="small" color="#8E8E93" />
        <Text style={styles.retryText}>Retrying connection...</Text>
      </View>
    </View>
  );
};

export default BlockchainErrorScreen;
