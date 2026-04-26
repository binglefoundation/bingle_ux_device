import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
  DeviceEventEmitter,
} from 'react-native';
import { ComposeIcon, AvatarPlaceholder, ZapIcon, ShieldIcon, WifiOffIcon, HelpCircleIcon } from '../components/Icons';
import { client, Contact } from '../api/client';
import { useErrorBoundary } from 'react-error-boundary';

const ConversationListScreen = ({ navigation }: any) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [natType, setNatType] = useState<string>('Unknown');
  const { showBoundary } = useErrorBoundary();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [contactsData, natTypeData] = await Promise.all([
          client.getContacts(),
          client.getNatType(),
        ]);
        setContacts(contactsData);
        setNatType(natTypeData);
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

  const filteredContacts = contacts.filter((contact) =>
    contact.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    contact.handle.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const renderNatIcon = () => {
    switch (natType) {
      case 'FullCone':
      case 'Open':
        return <ZapIcon size={24} />;
      case 'Restricted':
      case 'Moderate':
        return <ShieldIcon size={24} />;
      case 'Symmetric':
        return <WifiOffIcon size={24} />;
      case 'NoConnection':
        return <WifiOffIcon size={24} color="#FF3B30" />;
      default:
        return <HelpCircleIcon size={24} />;
    }
  };

  const renderItem = ({ item }: { item: Contact }) => (
    <TouchableOpacity
      style={styles.itemRow}
      onPress={() => navigation.navigate('Chat', { handle: item.handle, name: item.name })}
    >
      <View style={styles.avatarContainer}>
        <AvatarPlaceholder size={50} />
      </View>
      <View style={styles.itemContent}>
        <View style={styles.itemHeader}>
          <Text style={styles.name}>{item.name}</Text>
          <View style={styles.timeContainer}>
            <Text style={styles.time}>@{item.handle}</Text>
            <Text style={styles.chevron}>›</Text>
          </View>
        </View>
        <Text style={styles.messagePreview} numberOfLines={2}>
          Tap to chat
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity>
          {renderNatIcon()}
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Bingle Messages</Text>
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
        data={filteredContacts}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        style={styles.list}
      />
    </SafeAreaView>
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
