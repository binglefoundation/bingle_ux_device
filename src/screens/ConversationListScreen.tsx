import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  DeviceEventEmitter,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BingleJsi } from 'react-native-bingle-jsi';
import { ComposeIcon, AvatarPlaceholder, BingleIcon, MenuIcon } from '../components/Icons';
import { NatIndicator } from '../components/NatIndicator';
import { client, Conversation, Contact, ExportedKey } from '../api/client';
import { useErrorBoundary } from 'react-error-boundary';
import styles from './ConversationListScreen.scss';

export const normalizeHandleForMatch = (handle: string): string =>
  handle.toLowerCase().replace(/[^a-z0-9]/g, '');

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  
  // Reset hours to compare dates only
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  
  const diffTime = today.getTime() - messageDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays <= 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  } else {
    return date.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
  }
};

const ConversationListScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [lookupResult, setLookupResult] = useState<Contact | null>(null);
  const [natType, setNatType] = useState<string>('Unknown');
  const [myHandle, setMyHandle] = useState<string>('');
  const [isKeypairActive, setIsKeypairActive] = useState(false);
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [restartLabel, setRestartLabel] = useState<'Restart' | 'Stopping' | 'Starting'>('Restart');
  const [isExportingKey, setIsExportingKey] = useState(false);
  const [isExportKeyVisible, setIsExportKeyVisible] = useState(false);
  const [exportedKey, setExportedKey] = useState<ExportedKey | null>(null);
  const { showBoundary } = useErrorBoundary();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [conversationsData, natTypeData, status] = await Promise.all([
          client.getConversations(),
          client.getNatType(),
          client.getKeypairStatus(),
        ]);
        setConversations(conversationsData);
        setNatType(natTypeData);
        setIsKeypairActive(status.status === 'ACTIVE');
        if (status.handle) {
          setMyHandle(status.handle);
        }
      } catch (error) {
        showBoundary(error);
      }
    };
    fetchData();

    const subscription = DeviceEventEmitter.addListener('bingle:onMessage', () => {
      fetchData();
    });

    const listeningSubscription = DeviceEventEmitter.addListener('bingle:onListening', (event: { listening: boolean; nat_type: string }) => {
      if (!event.listening) {
        setNatType('NoConnection');
        return;
      }

      if (event.nat_type) {
        setNatType(event.nat_type);
      }
    });

    return () => {
      subscription.remove();
      listeningSubscription.remove();
    };
  }, [showBoundary]);

  useEffect(() => {
    if (!searchQuery || !searchQuery.trim()) {
      setLookupResult(null);
      return;
    }

    const doLookup = async () => {
      const registeredHandle = (searchQuery.startsWith('@') ? searchQuery.substring(1) : searchQuery).trim();
      const normalizedHandle = normalizeHandleForMatch(registeredHandle);

      if (normalizedHandle.length < 2) {
        setLookupResult(null);
        return;
      }
      
      // Don't lookup if it looks like we are typing a search for something already there
      const alreadyInConversations = conversations.some(
        c => normalizeHandleForMatch(c.contact.handle) === normalizedHandle ||
             c.contact.name.toLowerCase() === registeredHandle.toLowerCase()
      );
      
      if (alreadyInConversations) {
        setLookupResult(null);
        return;
      }

      try {
        const result = await client.handleLookup(normalizedHandle);
        if (result) {
          setLookupResult({
            id: result.id,
            name: registeredHandle,
            handle: registeredHandle,
          });
        } else {
          setLookupResult(null);
        }
      } catch (error) {
        setLookupResult(null);
      }
    };

    const debounce = setTimeout(doLookup, 500);
    return () => clearTimeout(debounce);
  }, [searchQuery, conversations]);

  const normalizedSearchQuery = normalizeHandleForMatch(
    searchQuery.startsWith('@') ? searchQuery.substring(1) : searchQuery
  );

  const filteredConversations = conversations.filter((conv) =>
    conv.contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    conv.contact.handle.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (normalizedSearchQuery.length > 0 &&
      normalizeHandleForMatch(conv.contact.handle).includes(normalizedSearchQuery))
  );

  const displayData = [...filteredConversations];
  if (lookupResult && !filteredConversations.find(
    c => normalizeHandleForMatch(c.contact.handle) === normalizeHandleForMatch(lookupResult.handle)
  )) {
    displayData.push({
      contact: lookupResult,
      lastMessage: undefined,
    } as Conversation);
  }


  const handleSelect = async (contact: Contact) => {
    try {
      // If we're starting a chat with someone not in our conversations/contacts,
      // adding them to contacts ensures they show up correctly.
      const allContacts = await client.getContacts();
      if (!allContacts.find(c => normalizeHandleForMatch(c.handle) === normalizeHandleForMatch(contact.handle))) {
        await client.addContact({ name: contact.name, handle: contact.handle });
      }
    } catch (error) {
      console.info('Failed to add contact on selection:', error);
    }
    navigation.navigate('Chat', { handle: contact.handle, name: contact.name });
  };

  const handleRestart = async () => {
    if (!isKeypairActive || isRestarting) {
      return;
    }

    const bingleJsiWithStop = BingleJsi as typeof BingleJsi & {
      stop?: () => Promise<void>;
    };

    if (typeof bingleJsiWithStop.stop !== 'function') {
      showBoundary(new Error('BingleJsi.stop is not available'));
      return;
    }

    try {
      setIsRestarting(true);
      setRestartLabel('Stopping');
      await bingleJsiWithStop.stop();
      setRestartLabel('Starting');
      await BingleJsi.start();
      setIsMenuVisible(false);
    } catch (error) {
      showBoundary(error);
    } finally {
      setIsRestarting(false);
      setRestartLabel('Restart');
    }
  };

  const isRestartEnabled = isKeypairActive && !isRestarting;
  const isExportKeyEnabled = isKeypairActive && !isExportingKey && !isRestarting;

  const handleExportKey = async () => {
    if (!isExportKeyEnabled) {
      return;
    }

    try {
      setIsExportingKey(true);
      const keyData = await client.getExportedKey();
      setExportedKey(keyData);
      setIsMenuVisible(false);
      setIsExportKeyVisible(true);
    } catch (error) {
      showBoundary(error);
    } finally {
      setIsExportingKey(false);
    }
  };

  const renderItem = ({ item }: { item: Conversation }) => (
    <TouchableOpacity
      style={styles.itemRow}
      onPress={() => handleSelect(item.contact)}
    >
      <View style={styles.avatarContainer}>
        <AvatarPlaceholder size={50} />
      </View>
      <View style={styles.itemContent}>
        <View style={styles.itemHeader}>
          <View style={styles.nameContainer}>
            <Text style={styles.name} numberOfLines={1}>{item.contact.name}</Text>
            {item.contact.name !== item.contact.handle && (
              <Text style={styles.handleTitle}> @{item.contact.handle}</Text>
            )}
          </View>
          <View style={styles.timeContainer}>
            <Text style={styles.time}>{formatDate(item.lastMessage?.timestamp)}</Text>
            <Text style={styles.chevron}>›</Text>
          </View>
        </View>
        <Text style={styles.messagePreview} numberOfLines={2}>
          {item.lastMessage ? item.lastMessage.text : 'Tap to chat'}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <NatIndicator natType={natType} size={24} />
        <View style={styles.headerTitleContainer}>
          <BingleIcon size={24} />
          <Text style={styles.headerTitle} numberOfLines={1} ellipsizeMode="tail"> Bingle{myHandle ? ` (${myHandle})` : ''}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerActionButton}
            onPress={() => navigation.navigate('NewMessage')}
            testID="conversation-compose-button"
          >
            <ComposeIcon size={24} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerActionButton}
            onPress={() => {
              if (!isRestarting) {
                setIsMenuVisible(previous => !previous);
              }
            }}
            testID="conversation-header-menu-button"
          >
            <MenuIcon size={24} />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        ListHeaderComponent={
          <View style={styles.searchContainer}>
            <View style={styles.searchBar}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Search for contact or conversation"
                placeholderTextColor="#8E8E93"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>
          </View>
        }
        stickyHeaderIndices={[0]}
        data={displayData}
        renderItem={renderItem}
        keyExtractor={(item) => item.contact.id}
        style={styles.list}
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          !searchQuery ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>
                No conversations yet.{"\n\n"}
                Search for a contact to start chatting!{"\n"}
                Try searching for 'relay' or 'echo' to test your connection.
              </Text>
            </View>
          ) : null
        }
      />

      {isMenuVisible && (
        <>
          <TouchableOpacity
            style={styles.menuOverlay}
            activeOpacity={1}
            onPress={() => {
              if (!isRestarting && !isExportingKey) {
                setIsMenuVisible(false);
              }
            }}
          />
          <View style={[styles.menuContainer, { top: insets.top + 44 }]}> 
            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleRestart}
              disabled={!isRestartEnabled}
              activeOpacity={isRestartEnabled ? 0.7 : 1}
              testID="conversation-menu-option-restart"
            >
              <Text style={isRestartEnabled || isRestarting ? styles.menuItemText : styles.menuItemDisabledText}>{restartLabel}</Text>
            </TouchableOpacity>
            <View style={styles.menuDivider} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleExportKey}
              disabled={!isExportKeyEnabled}
              activeOpacity={isExportKeyEnabled ? 0.7 : 1}
              testID="conversation-menu-option-export-key"
            >
              <Text style={isExportKeyEnabled ? styles.menuItemText : styles.menuItemDisabledText}>Export Key</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {isExportKeyVisible && exportedKey && (
        <TouchableOpacity
          style={styles.exportOverlay}
          activeOpacity={1}
          onPress={() => setIsExportKeyVisible(false)}
          testID="conversation-export-key-overlay"
        >
          <View style={styles.exportPage}>
            <Text style={styles.exportTitle}>Export Key</Text>
            <Text style={styles.exportLabel}>ID</Text>
            <Text style={styles.exportValue} selectable>{exportedKey.id}</Text>
            <Text style={styles.exportLabel}>Passphrase</Text>
            <Text style={styles.exportMnemonic} selectable>{exportedKey.passphrase}</Text>
            <Text style={styles.exportHint}>Tap anywhere to hide</Text>
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
};

export default ConversationListScreen;
