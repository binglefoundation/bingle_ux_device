import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  DeviceEventEmitter,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComposeIcon, AvatarPlaceholder, BingleIcon } from '../components/Icons';
import { NatIndicator } from '../components/NatIndicator';
import { client, Conversation } from '../api/client';
import { useErrorBoundary } from 'react-error-boundary';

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
  const [natType, setNatType] = useState<string>('Unknown');
  const [myHandle, setMyHandle] = useState<string>('');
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
      if (event.nat_type) {
        setNatType(event.nat_type);
      }
    });

    return () => {
      subscription.remove();
      listeningSubscription.remove();
    };
  }, [showBoundary]);

  const filteredConversations = conversations.filter((conv) =>
    conv.contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    conv.contact.handle.toLowerCase().includes(searchQuery.toLowerCase())
  );


  const renderItem = ({ item }: { item: Conversation }) => (
    <TouchableOpacity
      style={styles.itemRow}
      onPress={() => navigation.navigate('Chat', { handle: item.contact.handle, name: item.contact.name })}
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
          <Text style={styles.headerTitle}> Bingle{myHandle ? ` (${myHandle})` : ''}</Text>
        </View>
        <TouchableOpacity onPress={() => navigation.navigate('NewMessage')}>
          <ComposeIcon size={24} />
        </TouchableOpacity>
      </View>

      <FlatList
        ListHeaderComponent={
          <View style={styles.searchContainer}>
            <View style={styles.searchBar}>
              <Text style={styles.searchIcon}>🔍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Search"
                placeholderTextColor="#8E8E93"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>
          </View>
        }
        stickyHeaderIndices={[0]}
        data={filteredConversations}
        renderItem={renderItem}
        keyExtractor={(item) => item.contact.id}
        style={styles.list}
        keyboardDismissMode="on-drag"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchContainer: {
    padding: 10,
    backgroundColor: '#FFFFFF',
  },
  searchBar: {
    height: 36,
    borderRadius: 10,
    backgroundColor: '#E3E3E8',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  searchIcon: {
    fontSize: 16,
    color: '#8E8E93',
    marginRight: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 17,
    color: '#000000',
  },
  list: {
    flex: 1,
  },
  itemRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  avatarContainer: {
    marginRight: 12,
  },
  itemContent: {
    flex: 1,
    borderBottomWidth: 0.5,
    borderBottomColor: '#C6C6C8',
    paddingBottom: 10,
    justifyContent: 'center',
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: '600',
    color: '#000000',
  },
  nameContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flex: 1,
    marginRight: 8,
  },
  handleTitle: {
    fontSize: 13,
    color: '#8E8E93',
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  time: {
    fontSize: 15,
    color: '#8E8E93',
    marginRight: 4,
  },
  chevron: {
    fontSize: 15,
    color: '#C6C6C8',
  },
  messagePreview: {
    fontSize: 15,
    color: '#8E8E93',
    lineHeight: 20,
  },
});

export default ConversationListScreen;
