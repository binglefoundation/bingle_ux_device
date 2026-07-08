import React, { useState, useEffect, useRef } from 'react';
import { StatusBar, useColorScheme, ActivityIndicator, Text, DeviceEventEmitter } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ErrorBoundary } from 'react-error-boundary';

import ConversationListScreen from './src/screens/ConversationListScreen';
import ChatScreen from './src/screens/ChatScreen';
import NewMessageScreen from './src/screens/NewMessageScreen';
import ActivationScreen from './src/screens/ActivationScreen';
import ErrorScreen from './src/screens/ErrorScreen';
import BlockchainErrorScreen from './src/screens/BlockchainErrorScreen';
import UpgradeRequiredScreen from './src/screens/UpgradeRequiredScreen';
import {
  BingleJsi
} from 'react-native-bingle-jsi';
import { client } from './src/api/client';
import { BingleIcon } from './src/components/Icons';
import styles from './src/styles/App.scss';

const Stack = createNativeStackNavigator();

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [isActivated, setIsActivated] = useState<boolean | null>(null);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [blockchainError, setBlockchainError] = useState(false);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const engineStartedRef = useRef(false);

  // Start the native engine once the keypair is ACTIVE. Idempotent so it is safe
  // to call from every path that reaches ACTIVE (initial launch and first-run
  // activation), and so overlapping status polls can't double-start it.
  const startEngine = async () => {
    if (engineStartedRef.current) {
      return;
    }
    engineStartedRef.current = true;
    try {
      console.log('Starting BingleJsi...');
      await BingleJsi.start();
      console.log('BingleJsi started.');
    } catch (error) {
      // Let a later attempt retry if the engine failed to start.
      engineStartedRef.current = false;
      throw error;
    }
  };

  // Called by the activation screen once registration makes the keypair ACTIVE.
  // Without starting the engine here the app would show the conversation list
  // but never begin listening (no TrianglePing -> never Registered).
  const handleActivated = async () => {
    setIsActivated(true);
    try {
      await startEngine();
    } catch (error) {
      console.error('Failed to start BingleJsi after activation:', error);
    }
  };

  const checkActivation = async () => {
    console.log('Checking activation status...');
    let keypairStatus;
    try {
      keypairStatus = await client.getKeypairStatus();

    } catch (error) {
      console.error('Failed to check keypair status:', error);
      setIsActivated(false);
      return;
    }

    console.log('keypair status:', keypairStatus);
    if (keypairStatus.status === 'UPGRADE_REQUIRED') {
      // The app is too old to understand the current keypair. Halt here and
      // tell the user to upgrade; do not continue into the app.
      setUpgradeRequired(true);
    } else if (keypairStatus.status === 'NO_BLOCKCHAIN') {
      setBlockchainError(true);
    } else {
      setBlockchainError(false);
      if(keypairStatus.status === 'ACTIVE') {
        setIsActivated(true);
        await startEngine();
      }
      else {
        setIsActivated(false);
      }
    }
  };

  useEffect(() => {
    const listenSub = DeviceEventEmitter.addListener('bingle:onListening', (event: { listening: boolean; nat_type: string }) => {
      setIsListening(event.listening);
    });

    const errorSub = DeviceEventEmitter.addListener('bingle:blockchainError', () => {
      setBlockchainError(true);
    });

    const upgradeSub = DeviceEventEmitter.addListener('bingle:upgradeRequired', () => {
      setUpgradeRequired(true);
    });

    return () => {
      listenSub.remove();
      errorSub.remove();
      upgradeSub.remove();
    };
  }, []);

  useEffect(() => {
    checkActivation();
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary FallbackComponent={ErrorScreen} onReset={() => {
        setIsActivated(null);
        setBlockchainError(false);
        setUpgradeRequired(false);
      }}>
        <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
        {upgradeRequired ? (
          <UpgradeRequiredScreen />
        ) : blockchainError ? (
          <BlockchainErrorScreen onRecovered={checkActivation} />
        ) : isActivated === null ? (
          <SafeAreaView style={[styles.loadingContainer, { backgroundColor: isDarkMode ? '#000' : '#fff' }]}>
            <BingleIcon size={80} />
            <ActivityIndicator size="large" color="#32a87d" style={{ marginTop: 20 }} />
          </SafeAreaView>
        ) : !isActivated ? (
          <NavigationContainer>
            <ActivationScreen
              onActivated={handleActivated}
              onBlockchainError={() => setBlockchainError(true)}
            />
          </NavigationContainer>
        ) : (
          <NavigationContainer>
            <Stack.Navigator
                screenOptions={{
                  headerShown: false,
                }}
              >
                <Stack.Screen
                  name="ConversationList"
                  component={ConversationListScreen}
                />
                <Stack.Screen name="Chat" component={ChatScreen} />
                <Stack.Screen name="NewMessage" component={NewMessageScreen} />
              </Stack.Navigator>
          </NavigationContainer>
        )}
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default App;
