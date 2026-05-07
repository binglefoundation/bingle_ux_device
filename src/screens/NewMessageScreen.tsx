import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarPlaceholder } from '../components/Icons';
import { client, Contact } from '../api/client';

const NewMessageScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [recipient, setRecipient] = useState('');
  const [suggestions, setSuggestions] = useState<Contact[]>([]);
  const [lookupFailed, setLookupFailed] = useState(false);

  useEffect(() => {
    const searchContacts = async () => {
      setLookupFailed(false);
      if (recipient.trim().length > 0) {
        try {
          // In a real app, this would be a debounced API call
          const allContacts = await client.getContacts();
          const localFiltered = allContacts.filter(c => 
            c.name.toLowerCase().includes(recipient.toLowerCase()) || 
            c.handle.toLowerCase().includes(recipient.toLowerCase())
          );
          
          setSuggestions(localFiltered);

          // DESIGN_BLUEPRINT: perform global handle lookup if needed
          if (recipient.startsWith('@') || recipient.length > 3) {
             const handle = recipient.startsWith('@') ? recipient.substring(1) : recipient;
             try {
               const remote = await client.handleLookup(handle);
               if (remote) {
                  if (!localFiltered.find(c => c.handle === handle)) {
                     setSuggestions(prev => [...prev, { id: remote.id, name: handle, handle: handle }]);
                  }
               } else if (recipient.startsWith('@') && localFiltered.length === 0) {
                  // Explicit handle lookup failed and no local contact match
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
  }, [recipient]);

  const handleSelect = async (contact: Contact) => {
    try {
      // Add to local contacts if not already present
      const allContacts = await client.getContacts();
      if (!allContacts.find(c => c.handle === contact.handle)) {
        await client.addContact({ name: contact.name, handle: contact.handle });
      }
      navigation.navigate('Chat', { handle: contact.handle, name: contact.name });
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
        <View style={{ width: 50 }} />
      </View>

      <View style={styles.recipientInput}>
        <Text style={styles.label}>To:</Text>
        <TextInput
          style={[styles.input, lookupFailed && { color: '#FF3B30' }]}
          placeholder="Enter name or handle"
          value={recipient}
          onChangeText={setRecipient}
          autoFocus
          autoCapitalize="none"
        />
      </View>

      <ScrollView style={styles.suggestions} keyboardDismissMode="on-drag">
        {suggestions.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={styles.item}
            onPress={() => handleSelect(item)}
          >
            <AvatarPlaceholder size={40} />
            <View style={styles.itemInfo}>
              <Text style={styles.itemName}>{item.name}</Text>
              <Text style={styles.itemHandle}>@{item.handle}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    height: 44,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 0.5,
    borderBottomColor: '#C6C6C8',
  },
  headerButton: {
    color: '#007AFF',
    fontSize: 17,
    width: 60,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  recipientInput: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: '#C6C6C8',
  },
  label: {
    fontSize: 17,
    color: '#8E8E93',
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 17,
  },
  suggestions: {
    flex: 1,
  },
  item: {
    flexDirection: 'row',
    padding: 12,
    alignItems: 'center',
    borderBottomWidth: 0.5,
    borderBottomColor: '#E5E5EA',
  },
  itemInfo: {
    marginLeft: 12,
  },
  itemName: {
    fontSize: 17,
    fontWeight: '600',
  },
  itemHandle: {
    fontSize: 15,
    color: '#8E8E93',
  },
});

export default NewMessageScreen;
