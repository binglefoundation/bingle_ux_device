import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { client, KeypairStatus } from '../api/client';
import { useErrorBoundary } from 'react-error-boundary';

const ActivationScreen = ({ onActivated }: { onActivated: () => void }) => {
  const [status, setStatus] = useState<KeypairStatus>('None');
  const [requiredAlgo, setRequiredAlgo] = useState<number | undefined>();
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const { showBoundary } = useErrorBoundary();

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const data = await client.getKeypairStatus();
        setStatus(data.status);
        setRequiredAlgo(data.requiredAlgo);
        if (data.status === 'ACTIVE') {
          onActivated();
        }
      } catch (error) {
        showBoundary(error);
      }
    };

    checkStatus();
    const interval = setInterval(checkStatus, 10000); // Poll every 10s
    return () => clearInterval(interval);
  }, [onActivated, showBoundary]);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      await client.generateKeypair();
      const data = await client.getKeypairStatus();
      setStatus(data.status);
      setRequiredAlgo(data.requiredAlgo);
    } catch (error) {
      showBoundary(error);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!handle.trim()) return;
    setLoading(true);
    try {
      await client.registerKeypair(handle);
      onActivated();
    } catch (error) {
      showBoundary(error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Activate Bingle</Text>
        
        {status === 'None' && (
          <View>
            <Text style={styles.description}>
              You need to generate a new Algorand keypair to use Bingle.
            </Text>
            <TouchableOpacity style={styles.button} onPress={handleGenerate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate Keypair</Text>}
            </TouchableOpacity>
          </View>
        )}

        {status === 'UNFUNDED' && (
          <View>
            <Text style={styles.description}>
              Your account is not yet funded. Please send at least {requiredAlgo} ALGO to your address.
            </Text>
            <Text style={styles.status}>Status: Waiting for funding...</Text>
            <ActivityIndicator style={{ marginTop: 20 }} />
          </View>
        )}

        {status === 'FUNDED' && (
          <View>
            <Text style={styles.description}>
              Account funded! Now register your handle to start messaging.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your handle (e.g. alice)"
              value={handle}
              onChangeText={setHandle}
              autoCapitalize="none"
            />
            <TouchableOpacity style={styles.button} onPress={handleRegister} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Register Handle</Text>}
            </TouchableOpacity>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    flex: 1,
    padding: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  description: {
    fontSize: 17,
    textAlign: 'center',
    marginBottom: 32,
    color: '#333',
  },
  status: {
    fontSize: 15,
    color: '#8E8E93',
  },
  button: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
    minWidth: 200,
    alignItems: 'center',
  },
  buttonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
  input: {
    width: '100%',
    height: 50,
    borderWidth: 1,
    borderColor: '#C6C6C8',
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 17,
    marginBottom: 16,
  },
});

export default ActivationScreen;
