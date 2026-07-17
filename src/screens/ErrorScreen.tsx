import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FallbackProps } from 'react-error-boundary';
import styles from './ErrorScreen.scss';

const ErrorScreen = ({ error, resetErrorBoundary }: FallbackProps) => {
  const insets = useSafeAreaInsets();
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack : null;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.message}>{errorMessage}</Text>

      {errorStack && (
        <ScrollView style={styles.detailsContainer}>
          <Text style={[styles.detailsText, { fontFamily: 'Courier' }]}>
            {errorStack}
          </Text>
        </ScrollView>
      )}

      <TouchableOpacity style={styles.button} onPress={resetErrorBoundary}>
        <Text style={styles.buttonText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );
};

export default ErrorScreen;
