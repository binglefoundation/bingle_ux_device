import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarPlaceholder } from '../components/Icons';
import { client, Contact } from '../api/client';
import { useTransportNonce } from '../hooks/useTransportNonce';
import styles from './NewMessageScreen.scss';

// A local contact, or a registered handle found by the search (bingle_ux_rn#145), marked
// when it is the handle typed.
type Suggestion = Contact & { exact?: boolean };

const NewMessageScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [recipient, setRecipient] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [lookupFailed, setLookupFailed] = useState(false);
  // True when a remote (blockchain-backed) handle lookup was wanted but the
  // transport was down, so we skipped it and hint the user is offline.
  const [lookupOffline, setLookupOffline] = useState(false);
  // Bumps when the transport comes up so the transport-gated lookup below
  // re-runs rather than leaving a stale "offline" hint.
  const transportNonce = useTransportNonce();

  useEffect(() => {
    const searchContacts = async () => {
      setLookupFailed(false);
      setLookupOffline(false);
      if (recipient.trim().length > 0) {
        try {
          // In a real app, this would be a debounced API call
          const allContacts = await client.getContacts();
          const localFiltered = allContacts.filter(
            c =>
              c.name.toLowerCase().includes(recipient.toLowerCase()) ||
              c.handle.toLowerCase().includes(recipient.toLowerCase()),
          );

          setSuggestions(localFiltered);

          // DESIGN_BLUEPRINT: once enough has been typed, run a partial (prefix)
          // handle lookup and surface the match under its canonical handle.
          const handle = recipient.startsWith('@')
            ? recipient.substring(1)
            : recipient;
          if (handle.length >= 3) {
            // Gate the blockchain-backed lookup on the transport being up. Most
            // mobile network failures mean no signal, so skip the doomed round-trip
            // and hint offline instead of surfacing a lookup error.
            const online = await client.networkAvailable(false);
            if (!online) {
              setLookupOffline(true);
              return;
            }
            try {
              // Every registered handle starting with what was typed, the
              // exact match first (bingle_ux_rn#145), under its canonical handle.
              const matches = await client.handleLookupMatches(handle);
              const shown = new Set(
                localFiltered.map(c => c.handle.toLowerCase()),
              );
              const remote: Suggestion[] = [];
              for (const match of matches) {
                const key = match.canonicalHandle.toLowerCase();
                if (!shown.has(key)) {
                  shown.add(key);
                  remote.push({
                    id: match.id,
                    name: match.canonicalHandle,
                    handle: match.canonicalHandle,
                    exact: match.exact,
                  });
                }
              }
              if (remote.length > 0) {
                setSuggestions(prev => [...prev, ...remote]);
              } else if (
                matches.length === 0 &&
                recipient.startsWith('@') &&
                localFiltered.length === 0
              ) {
                // Explicit handle lookup found no match and no local contact match
                setLookupFailed(true);
              }
            } catch (e) {
              console.info('Global lookup failed:', e);
              if (recipient.startsWith('@')) {
                setLookupFailed(true);
              }
            }
          }
        } catch (error) {
          // Silently handle search errors
          console.info('Search contacts failed:', error);
        }
      } else {
        setSuggestions([]);
      }
    };

    const timeoutId = setTimeout(searchContacts, 300);
    return () => clearTimeout(timeoutId);
  }, [recipient, transportNonce]);

  const handleSelect = async (contact: Contact) => {
    try {
      // A blocked user can't be messaged (bingle_ux_rn#214); search already hides them.
      if (await client.isBlocked(contact.handle)) {
        return;
      }
      // Add to local contacts if not already present
      const allContacts = await client.getContacts();
      if (!allContacts.find(c => c.handle === contact.handle)) {
        await client.addContact({ name: contact.name, handle: contact.handle });
      }
      navigation.replace('Chat', {
        handle: contact.handle,
        name: contact.name,
      });
    } catch (error) {
      console.info('Selection failed:', error);
      setLookupFailed(true);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.headerButton}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Message</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.recipientInput}>
        <Text style={styles.label}>To:</Text>
        <TextInput
          style={[styles.input, lookupFailed && styles.inputError]}
          placeholder="Enter name or handle"
          value={recipient}
          onChangeText={setRecipient}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          textContentType="none"
        />
      </View>

      {lookupOffline && (
        <Text style={styles.offlineHint} testID="new-message-offline-hint">
          You appear to be offline. Connect to a network to search for new
          contacts.
        </Text>
      )}

      <ScrollView style={styles.suggestions} keyboardDismissMode="on-drag">
        {suggestions.map(item => (
          <TouchableOpacity
            key={item.id}
            style={styles.item}
            onPress={() => handleSelect(item)}
          >
            <AvatarPlaceholder size={40} />
            <View style={styles.itemInfo}>
              <Text style={styles.itemName}>{item.name}</Text>
              <Text style={styles.itemHandle}>
                @{item.handle}
                {item.exact ? (
                  <Text testID="new-message-exact-match"> · exact match</Text>
                ) : null}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

export default NewMessageScreen;
