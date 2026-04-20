import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';

interface ErrorScreenProps {
  error: Error;
  resetErrorBoundary: () => void;
}

const ErrorScreen = ({ error, resetErrorBoundary }: ErrorScreenProps) => {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.message}>{error.message}</Text>
      
      <ScrollView style={styles.detailsContainer}>
        <Text style={styles.detailsText}>{error.stack}</Text>
      </ScrollView>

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
