import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FallbackProps } from 'react-error-boundary';

const ErrorScreen = ({ error, resetErrorBoundary }: FallbackProps) => {
  const insets = useSafeAreaInsets();
  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.message}>{errorMessage}</Text>
      
      {errorStack && (
        <ScrollView style={styles.detailsContainer}>
          <Text style={styles.detailsText}>{errorStack}</Text>
        </ScrollView>
      )}

      <TouchableOpacity style={styles.button} onPress={resetErrorBoundary}>
        <Text style={styles.buttonText}>Try Again</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#FF3B30',
  },
  message: {
    fontSize: 17,
    textAlign: 'center',
    marginBottom: 20,
    color: '#333',
  },
  detailsContainer: {
    flex: 0.5,
    backgroundColor: '#F2F2F7',
    padding: 10,
    borderRadius: 8,
    width: '100%',
    marginBottom: 20,
  },
  detailsText: {
    fontSize: 12,
    fontFamily: 'Courier',
    color: '#8E8E93',
  },
  button: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
  },
  buttonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
});

export default ErrorScreen;
