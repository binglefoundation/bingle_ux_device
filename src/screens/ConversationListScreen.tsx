import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  DeviceEventEmitter,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ComposeIcon,
  AvatarPlaceholder,
  BingleIcon,
  MenuIcon,
} from '../components/Icons';
import { NatIndicator } from '../components/NatIndicator';
import CheckingForMessages from '../components/CheckingForMessages';
import { client, Conversation, Contact } from '../api/client';
import { APP_VERSION } from '../constants';
import { useErrorBoundary } from 'react-error-boundary';
import { useAccount } from '../context/AccountContext';
import { useAppMenu } from '../hooks/useAppMenu';
import { useNudgeAffordance } from '../hooks/useNudgeAffordance';
import { useTransportNonce } from '../hooks/useTransportNonce';
import AppMenu from '../components/AppMenu';
import styles from './ConversationListScreen.scss';
import { APP_NAME } from '../branding';

export const normalizeHandleForMatch = (handle: string): string =>
  handle.toLowerCase().replace(/[^a-z0-9]/g, '');

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();

  // Reset hours to compare dates only
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );

  const diffTime = today.getTime() - messageDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  } else {
    return date.toLocaleDateString([], {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  }
};

const ConversationListScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [lookupResult, setLookupResult] = useState<Contact | null>(null);
  // True when a search wanted a blockchain-backed handle lookup but the transport
  // was down, so we skipped the doomed round-trip and hint the user is offline.
  const [searchOffline, setSearchOffline] = useState(false);
  const [natType, setNatType] = useState<string>('Unknown');
  const [network, setNetwork] = useState<string | null>(null);
  // Handle + ACTIVE state come from AccountContext (resolved once at startup); no
  // per-fetch keypair-status / blockchain read is needed here.
  const { myHandle, isActive: isKeypairActive } = useAccount();
  const { showBoundary } = useErrorBoundary();
  const menu = useAppMenu(isKeypairActive, showBoundary);
  // Bumps when the transport comes up, so the offline/lookup check below
  // re-runs instead of staying stuck on a stale "offline" hint.
  const transportNonce = useTransportNonce();

  // The nudge-tap "checking for messages…" affordance (issue #12). Clears once a
  // new inbound message lands — here the newest inbound lastMessage arrival time
  // advancing past the value captured when checking began — or the banner is
  // tapped. Arrival, not send time: a store-and-forward message fetched now can
  // carry a send time from before checking began.
  const latestInboundTimestamp = useMemo(() => {
    let latest = 0;
    for (const conversation of conversations) {
      const message = conversation.lastMessage;
      if (message && message.sender !== 'me') {
        latest = Math.max(
          latest,
          new Date(message.deliveredAt ?? message.sentAt).getTime(),
        );
      }
    }
    return latest;
  }, [conversations]);
  const { checkingForMessages, dismissCheckingForMessages } =
    useNudgeAffordance(latestInboundTimestamp);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [conversationsData, natTypeData, networkData] = await Promise.all(
          [client.getConversations(), client.getNatType(), client.getNetwork()],
        );
        setConversations(conversationsData);
        setNatType(natTypeData);
        setNetwork(networkData);
      } catch (error) {
        showBoundary(error);
      }
    };
    fetchData();

    const subscription = DeviceEventEmitter.addListener(
      'bingle:onMessage',
      () => {
        fetchData();
      },
    );

    const listeningSubscription = DeviceEventEmitter.addListener(
      'bingle:onListening',
      (event: { listening: boolean; nat_type: string }) => {
        if (!event.listening) {
          setNatType('NoConnection');
          return;
        }

        if (event.nat_type) {
          setNatType(event.nat_type);
        }
      },
    );

    return () => {
      subscription.remove();
      listeningSubscription.remove();
    };
  }, [showBoundary]);

  useEffect(() => {
    if (!searchQuery || !searchQuery.trim()) {
      setLookupResult(null);
      setSearchOffline(false);
      return;
    }

    const doLookup = async () => {
      const registeredHandle = (
        searchQuery.startsWith('@') ? searchQuery.substring(1) : searchQuery
      ).trim();
      const normalizedHandle = normalizeHandleForMatch(registeredHandle);

      if (normalizedHandle.length < 2) {
        setLookupResult(null);
        setSearchOffline(false);
        return;
      }

      // Don't lookup if it looks like we are typing a search for something already there
      const alreadyInConversations = conversations.some(
        c =>
          normalizeHandleForMatch(c.contact.handle) === normalizedHandle ||
          c.contact.name.toLowerCase() === registeredHandle.toLowerCase(),
      );

      if (alreadyInConversations) {
        setLookupResult(null);
        setSearchOffline(false);
        return;
      }

      // Gate the blockchain-backed handle lookup on the transport being up. Most
      // mobile network failures mean no signal, so skip the doomed round-trip and
      // hint offline rather than spinning or letting a lookup error surface.
      const online = await client.networkAvailable(false);
      if (!online) {
        setLookupResult(null);
        setSearchOffline(true);
        return;
      }
      setSearchOffline(false);

      try {
        // Partial (prefix) lookup: surface the match under its canonical handle
        // rather than whatever prefix the user typed.
        const result = await client.handleLookupPartial(registeredHandle);
        if (result) {
          setLookupResult({
            id: result.id,
            name: result.canonicalHandle,
            handle: result.canonicalHandle,
          });
        } else {
          setLookupResult(null);
        }
      } catch {
        setLookupResult(null);
      }
    };

    const debounce = setTimeout(doLookup, 500);
    return () => clearTimeout(debounce);
  }, [searchQuery, conversations, transportNonce]);

  const normalizedSearchQuery = normalizeHandleForMatch(
    searchQuery.startsWith('@') ? searchQuery.substring(1) : searchQuery,
  );

  const filteredConversations = conversations.filter(
    conv =>
      conv.contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      conv.contact.handle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (normalizedSearchQuery.length > 0 &&
        normalizeHandleForMatch(conv.contact.handle).includes(
          normalizedSearchQuery,
        )),
  );

  const displayData = [...filteredConversations];
  if (
    lookupResult &&
    !filteredConversations.find(
      c =>
        normalizeHandleForMatch(c.contact.handle) ===
        normalizeHandleForMatch(lookupResult.handle),
    )
  ) {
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
      if (
        !allContacts.find(
          c =>
            normalizeHandleForMatch(c.handle) ===
            normalizeHandleForMatch(contact.handle),
        )
      ) {
        await client.addContact({ name: contact.name, handle: contact.handle });
      }
    } catch (error) {
      console.info('Failed to add contact on selection:', error);
    }
    navigation.navigate('Chat', { handle: contact.handle, name: contact.name });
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
            <Text style={styles.name} numberOfLines={1}>
              {item.contact.name}
            </Text>
            {item.contact.name !== item.contact.handle && (
              <Text style={styles.handleTitle}> @{item.contact.handle}</Text>
            )}
          </View>
          <View style={styles.timeContainer}>
            <Text style={styles.time}>
              {formatDate(item.lastMessage?.sentAt)}
            </Text>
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
          <View style={styles.headerTitleText}>
            <Text
              style={styles.headerTitle}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {' '}
              {APP_NAME}
              {myHandle ? ` (${myHandle})` : ''}
            </Text>
            {network ? (
              <View style={styles.networkRow}>
                <Text
                  style={styles.networkLabel}
                  numberOfLines={1}
                  testID="conversation-network-label"
                >
                  {' '}
                  {network}
                </Text>
                <Text
                  style={styles.versionLabel}
                  numberOfLines={1}
                  testID="conversation-version-label"
                >
                  {APP_VERSION}
                </Text>
              </View>
            ) : null}
          </View>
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
              if (!menu.isRestarting) {
                menu.setIsMenuVisible(previous => !previous);
              }
            }}
            testID="conversation-header-menu-button"
          >
            <MenuIcon size={24} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Nudge-tap affordance: below the status row, above the list (#12). */}
      <CheckingForMessages
        visible={checkingForMessages}
        onDismiss={dismissCheckingForMessages}
      />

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
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                textContentType="none"
              />
            </View>
          </View>
        }
        stickyHeaderIndices={[0]}
        data={displayData}
        renderItem={renderItem}
        keyExtractor={item => item.contact.id}
        style={styles.list}
        keyboardDismissMode="on-drag"
        ListFooterComponent={
          searchOffline && !!searchQuery ? (
            <View style={styles.emptyContainer}>
              <Text
                style={styles.emptyText}
                testID="conversation-search-offline-hint"
              >
                You appear to be offline.{'\n'}
                Connect to a network to search for new contacts.
              </Text>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          !searchQuery ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>
                No conversations yet.{'\n\n'}
                Search for a contact to start chatting!{'\n'}
                Try searching for 'echo' to test your connection.
              </Text>
            </View>
          ) : undefined
        }
      />

      <AppMenu
        menu={menu}
        topOffset={insets.top + 44}
        testIDPrefix="conversation"
        onSettings={() => navigation.navigate('Settings')}
        onAbout={() => navigation.navigate('About')}
      />
    </View>
  );
};

export default ConversationListScreen;
