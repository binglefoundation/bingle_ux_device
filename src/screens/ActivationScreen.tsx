import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Image,
  ScrollView,
  Platform,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import { Copy, Check } from 'lucide-react-native';
import { client, KeypairStatus } from '../api/client';
import { BingleIcon } from '../components/Icons';
import { useErrorBoundary } from 'react-error-boundary';

const ActivationScreen = ({ onActivated }: { onActivated: () => void }) => {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<KeypairStatus>('None');
  const [requiredAlgo, setRequiredAlgo] = useState<number | undefined>();
  const [address, setAddress] = useState<string | undefined>();
  const [handle, setHandle] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const { showBoundary } = useErrorBoundary();

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const data = await client.getKeypairStatus();
        setStatus(data.status);
        setRequiredAlgo(data.requiredAlgo);
        setAddress(data.address);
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
      setAddress(data.address);
    } catch (error) {
      showBoundary(error);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAddress = () => {
    if (address) {
      Clipboard.setString(address);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    }
  };

  const handleOpenWallet = () => {
    if (fundUrl) {
      Linking.openURL(fundUrl).catch((err) => console.error('Failed to open URL:', err));
    }
  };

  const handleCopyUrl = () => {
    if (fundUrl) {
      Clipboard.setString(fundUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const fundAmount = requiredAlgo || 1.5;
  const fundUrl = address ? `algorand://${address}?amount=${fundAmount}` : '';
  const qrCodeUrl = address ? `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(fundUrl)}` : '';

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
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <BingleIcon size={60} />
        <Text style={styles.title}>Activate Bingle</Text>
        
        {status === 'None' && (
          <View style={styles.section}>
            <Text style={styles.description}>
              You need to generate a new Algorand keypair to use Bingle.
            </Text>
            <TouchableOpacity style={styles.button} onPress={handleGenerate} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Generate Keypair</Text>}
            </TouchableOpacity>
          </View>
        )}

        {status === 'UNFUNDED' && address && (
          <View style={styles.section}>
            <Text style={styles.subtitle}>Activation Required</Text>
            <Text style={styles.description}>
              To activate Bingle, start by funding this Algorand address with {fundAmount} Algo
            </Text>
            
            <View style={styles.qrContainer}>
              <Image 
                source={{ uri: qrCodeUrl }} 
                style={styles.qrCode} 
              />
            </View>

            <View style={styles.addressBox}>
              <View style={styles.addressTextContainer}>
                <Text style={styles.addressText}>{address}</Text>
              </View>
              <TouchableOpacity 
                onPress={handleCopyAddress}
                style={styles.copyButton}
              >
                {copiedAddress ? <Check size={20} color="#007AFF" /> : <Copy size={20} color="#007AFF" />}
              </TouchableOpacity>
            </View>

            <TouchableOpacity onPress={handleOpenWallet} style={styles.linkButton}>
              <Text style={styles.linkText}>Open in Algorand Wallet</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={handleCopyUrl} style={styles.linkButton}>
              <View style={styles.linkWithIcon}>
                {copiedUrl ? <Check size={18} color="#007AFF" /> : <Copy size={18} color="#007AFF" />}
                <Text style={styles.linkText}>{copiedUrl ? 'Copied Link' : 'Copy Link'}</Text>
              </View>
            </TouchableOpacity>

            <Text style={styles.status}>Status: Waiting for funding...</Text>
            <ActivityIndicator style={{ marginTop: 20 }} />
          </View>
        )}

        {status === 'FUNDED' && (
          <View style={styles.section}>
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
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  scrollContent: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100%',
  },
  section: {
    width: '100%',
    alignItems: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 24,
  },
  subtitle: {
    fontSize: 22,
    fontWeight: '600',
    marginBottom: 16,
  },
  description: {
    fontSize: 17,
    textAlign: 'center',
    marginBottom: 32,
    color: '#333',
    maxWidth: 300,
  },
  qrContainer: {
    padding: 16,
    backgroundColor: 'white',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
    marginBottom: 32,
  },
  qrCode: {
    width: 200,
    height: 200,
  },
  addressBox: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 400,
    marginBottom: 24,
    gap: 8,
  },
  addressTextContainer: {
    flex: 1,
    padding: 12,
    backgroundColor: '#F2F2F7',
    borderRadius: 8,
    justifyContent: 'center',
  },
  addressText: {
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: '#000',
  },
  copyButton: {
    width: 48,
    height: 48,
    backgroundColor: '#F2F2F7',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  status: {
    fontSize: 15,
    color: '#8E8E93',
  },
  linkButton: {
    marginBottom: 24,
  },
  linkWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  linkText: {
    color: '#007AFF',
    fontSize: 17,
    fontWeight: '600',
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
