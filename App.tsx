import React, { useState, useEffect } from 'react';
import { StatusBar, useColorScheme, ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ErrorBoundary } from 'react-error-boundary';

import ConversationListScreen from './src/screens/ConversationListScreen';
import ChatScreen from './src/screens/ChatScreen';
import NewMessageScreen from './src/screens/NewMessageScreen';
import ActivationScreen from './src/screens/ActivationScreen';
import ErrorScreen from './src/screens/ErrorScreen';
import { client } from './src/api/client';

const Stack = createNativeStackNavigator();

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [isActivated, setIsActivated] = useState<boolean | null>(null);

  useEffect(() => {
    const checkActivation = async () => {
      console.log('Checking activation status...');
      try {
        const { status } = await client.getKeypairStatus();
        console.log('Activation status:', status);
        setIsActivated(status === 'ACTIVE');
      } catch (error) {
        console.error('Failed to check activation status:', error);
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
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: isDarkMode ? '#000' : '#fff' }}>
            <ActivityIndicator size="large" color="#007AFF" />
          </View>
        ) : (
          <NavigationContainer>
            {!isActivated ? (
              <ActivationScreen onActivated={() => setIsActivated(true)} />
            ) : (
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
            )}
          </NavigationContainer>
        )}
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default App;
