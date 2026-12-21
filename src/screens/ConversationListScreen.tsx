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
import {
  ComposeIcon,
  AvatarPlaceholder,
  BingleIcon,
  MenuIcon,
  ShieldIcon,
} from '../components/Icons';
import {
  NatIndicator,
  natStatusAfterListening,
} from '../components/NatIndicator';
import CheckingForMessages from '../components/CheckingForMessages';
import HandleText from '../components/HandleText';
import {
  client,
  Conversation,
  Contact,
  READ_STATE_CHANGED_EVENT,
  type ListeningEvent,
  type NatStatus,
} from '../api/client';
import { APP_VERSION } from '../constants';
import { useErrorBoundary } from 'react-error-boundary';
import { useAccount } from '../context/AccountContext';
import { useAppMenu } from '../hooks/useAppMenu';
import { useNudge } from '../context/NudgeContext';
import { useTransportNonce } from '../hooks/useTransportNonce';
import AppMenu from '../components/AppMenu';
import styles from './ConversationListScreen.scss';
import { APP_NAME, MODERATORS_NAME } from '../branding';
import { isReportAccount, moderatorsMessageText } from '../api/report';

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
  // Registered handles matching the search, exact match first (bingle_ux_rn#145).
  const [lookupResults, setLookupResults] = useState<Contact[]>([]);
  // True when a search wanted a blockchain-backed handle lookup but the transport
  // was down, so we skipped the doomed round-trip and hint the user is offline.
  const [searchOffline, setSearchOffline] = useState(false);
  const [natStatus, setNatStatus] = useState<NatStatus>({
    nat_type: 'Unknown',
  });
  const [network, setNetwork] = useState<string | null>(null);
  // Handle + ACTIVE state come from AccountContext (resolved once at startup); no
  // per-fetch keypair-status / blockchain read is needed here.
  const { myHandle, isActive: isKeypairActive } = useAccount();
  const { showBoundary } = useErrorBoundary();
  const menu = useAppMenu(isKeypairActive, showBoundary);
  // Bumps when the transport comes up, so the offline/lookup check below
  // re-runs instead of staying stuck on a stale "offline" hint.
  const transportNonce = useTransportNonce();

  // The nudge-tap "checking for messages…" affordance (issue bingle_ux_rn#12). The app-wide
  // nudge state clears it (issue bingle_ux_rn#100); a tap on the banner dismisses it.
  const { checkingForMessages, mailboxCheck, dismissCheckingForMessages } =
    useNudge();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [conversationsData, natStatusData, networkData] =
          await Promise.all([
            client.getConversations(),
            client.getNatType(),
            client.getNetwork(),
          ]);
        setConversations(conversationsData);
        setNatStatus(natStatusData);
        setNetwork(networkData);
      } catch (error) {
        showBoundary(error);
      }
    };
    fetchData();

    // Reload whenever the list comes back into view (issue bingle_ux_rn#200): blocking or
    // unblocking someone elsewhere (report, chat menu, Settings) changes which
    // conversations show, and returning here doesn't remount the screen.
    const unsubscribeFocus = navigation.addListener('focus', () => {
      fetchData();
    });

    const subscription = DeviceEventEmitter.addListener(
      'bingle:onMessage',
      () => {
        fetchData();
      },
    );

    // Reading a conversation changes its unread count (issue bingle_ux_rn#180).
    const readStateSubscription = DeviceEventEmitter.addListener(
      READ_STATE_CHANGED_EVENT,
      () => {
        fetchData();
      },
    );

    const listeningSubscription = DeviceEventEmitter.addListener(
      'bingle:onListening',
      (event: ListeningEvent) => {
        setNatStatus(previous => natStatusAfterListening(previous, event));
      },
    );

    return () => {
      unsubscribeFocus();
      subscription.remove();
      readStateSubscription.remove();
      listeningSubscription.remove();
    };
  }, [showBoundary, navigation]);

  useEffect(() => {
    if (!searchQuery || !searchQuery.trim()) {
      setLookupResults([]);
      setSearchOffline(false);
      return;
    }

    const doLookup = async () => {
      const registeredHandle = (
        searchQuery.startsWith('@') ? searchQuery.substring(1) : searchQuery
      ).trim();
      const normalizedHandle = normalizeHandleForMatch(registeredHandle);

      if (normalizedHandle.length < 2) {
        setLookupResults([]);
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
        setLookupResults([]);
        setSearchOffline(false);
        return;
      }

      // Gate the blockchain-backed handle lookup on the transport being up. Most
      // mobile network failures mean no signal, so skip the doomed round-trip and
      // hint offline rather than spinning or letting a lookup error surface.
      const online = await client.networkAvailable(false);
      if (!online) {
        setLookupResults([]);
        setSearchOffline(true);
        return;
      }
      setSearchOffline(false);

      try {
        // Every registered handle starting with what was typed, the exact
        // match first (bingle_ux_rn#145), under its canonical handle rather than whatever
        // prefix the user typed.
        const matches = await client.handleLookupMatches(registeredHandle);
        // The report account shows as the moderators' entry (#13), as it
        // does in the list.
        const results = await Promise.all(
          matches.map(async (match): Promise<Contact> => {
            const moderators = await isReportAccount(
              match.canonicalHandle,
            ).catch(() => false);
            return moderators
              ? {
                  id: match.id,
                  name: MODERATORS_NAME,
                  handle: match.canonicalHandle,
                  moderators: true,
                }
              : {
                  id: match.id,
                  name: match.canonicalHandle,
                  handle: match.canonicalHandle,
                };
          }),
        );
        setLookupResults(results);
      } catch {
        setLookupResults([]);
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
  for (const result of lookupResults) {
    const key = normalizeHandleForMatch(result.handle);
    if (
      !displayData.find(c => normalizeHandleForMatch(c.contact.handle) === key)
    ) {
      displayData.push({
        contact: result,
        lastMessage: undefined,
      } as Conversation);
    }
  }

  const handleSelect = async (contact: Contact) => {
    // A blocked user can't be messaged (bingle_ux_rn#214); the list and search already
    // hide them.
    if (await client.isBlocked(contact.handle).catch(() => false)) {
      return;
    }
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
            <View style={styles.nameRow}>
              {item.contact.moderators ? (
                <View
                  style={styles.moderatorsMarker}
                  testID={`conversation-moderators-${item.contact.handle}`}
                >
                  <ShieldIcon size={16} />
                </View>
              ) : null}
              <View
                style={styles.nameFit}
                testID={`conversation-name-${item.contact.handle}`}
              >
                <HandleText style={styles.name}>{item.contact.name}</HandleText>
              </View>
            </View>
            {!item.contact.moderators &&
              item.contact.name !== item.contact.handle && (
                <HandleText style={styles.handleTitle}>
                  {`@${item.contact.handle}`}
                </HandleText>
              )}
          </View>
          <View style={styles.timeContainer}>
            <Text style={styles.time}>
              {formatDate(item.lastMessage?.sentAt)}
            </Text>
            <Text style={styles.chevron}>›</Text>
          </View>
        </View>
        <View style={styles.previewRow}>
          <Text
            style={[
              styles.messagePreview,
              styles.previewText,
              !!item.unreadCount && styles.messagePreviewUnread,
            ]}
            numberOfLines={2}
          >
            {item.lastMessage
              ? item.contact.moderators
                ? moderatorsMessageText(item.lastMessage.text)
                : item.lastMessage.text
              : 'Tap to chat'}
          </Text>
          {!!item.unreadCount && (
            <View
              style={styles.unreadBadge}
              testID={`conversation-unread-${item.contact.handle}`}
            >
              <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <NatIndicator
          natType={natStatus.nat_type}
          natTypeV6={natStatus.nat_type_v6}
          ipFamilyInUse={natStatus.ip_family_in_use}
          ipv4ViaNat64={natStatus.ipv4_via_nat64}
          size={24}
        />
        <View style={styles.headerTitleContainer}>
          <BingleIcon size={24} />
          <View style={styles.headerTitleText}>
            <HandleText style={styles.headerTitle}>
              {` ${APP_NAME}${myHandle ? ` (${myHandle})` : ''}`}
            </HandleText>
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

      {/* Nudge-tap affordance: below the status row, above the list (bingle_ux_rn#12). */}
      <CheckingForMessages
        visible={checkingForMessages}
        progress={mailboxCheck}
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
        onDeleteAccount={
          client.canDeleteAccount()
            ? () => navigation.navigate('DeleteAccount')
            : undefined
        }
      />
    </View>
  );
};

export default ConversationListScreen;
