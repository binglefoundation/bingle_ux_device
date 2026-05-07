import React, { useState, useEffect } from 'react';
import { StatusBar, useColorScheme, ActivityIndicator, Text, StyleSheet, DeviceEventEmitter } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ErrorBoundary } from 'react-error-boundary';

import ConversationListScreen from './src/screens/ConversationListScreen';
import ChatScreen from './src/screens/ChatScreen';
import NewMessageScreen from './src/screens/NewMessageScreen';
import ActivationScreen from './src/screens/ActivationScreen';
import ErrorScreen from './src/screens/ErrorScreen';
import { client } from './src/api/client';
import { BingleIcon } from './src/components/Icons';

const Stack = createNativeStackNavigator();

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [isActivated, setIsActivated] = useState<boolean | null>(null);
  const [isListening, setIsListening] = useState<boolean>(false);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('bingle:onListening', (event: { listening: boolean; nat_type: string }) => {
      setIsListening(event.listening);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const checkActivation = async () => {
      console.log('Checking activation status...');
      try {
        const { status } = await client.getKeypairStatus();
        console.log('keypair status:', status);
        setIsActivated(status === 'ACTIVE');
      } catch (error) {
        console.error('Failed to check keypair status:', error);
        setIsActivated(false);
      }
    };
    checkActivation();
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary FallbackComponent={ErrorScreen} onReset={() => setIsActivated(null)}>
        <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
        {isActivated === null ? (
          <SafeAreaView style={[styles.loadingContainer, { backgroundColor: isDarkMode ? '#000' : '#fff' }]}>
            <BingleIcon size={80} />
            <ActivityIndicator size="large" color="#007AFF" style={{ marginTop: 20 }} />
          </SafeAreaView>
        ) : !isActivated ? (
          <NavigationContainer>
            <ActivationScreen onActivated={() => setIsActivated(true)} />
          </NavigationContainer>
        ) : !isListening ? (
          <SafeAreaView style={[styles.loadingContainer, { backgroundColor: isDarkMode ? '#000' : '#fff' }]}>
            <BingleIcon size={80} />
            <ActivityIndicator size="large" color="#007AFF" style={{ marginTop: 20 }} />
            <Text style={styles.loadingText}>Registering with Bingle network</Text>
          </SafeAreaView>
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

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff', // We should probably use theme colors here, but keeping it simple for now
  },
  loadingText: {
    marginTop: 15,
    fontSize: 16,
    color: '#8E8E93',
  },
});

export default App;
