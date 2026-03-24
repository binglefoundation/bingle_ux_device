import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
} from 'react-native';
import { ComposeIcon, AvatarPlaceholder } from '../components/Icons';
import { MOCK_CONVERSATIONS, Conversation } from '../mockData';

const ConversationListScreen = ({ navigation }: any) => {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredConversations = MOCK_CONVERSATIONS.filter((conv) =>
    conv.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    conv.lastMessage.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const renderItem = ({ item }: { item: Conversation }) => (
    <TouchableOpacity
      style={styles.itemRow}
      onPress={() => navigation.navigate('Chat', { conversation: item })}
    >
      <View style={styles.avatarContainer}>
        <AvatarPlaceholder size={50} />
      </View>
      <View style={styles.itemContent}>
        <View style={styles.itemHeader}>
          <Text style={styles.name}>{item.name}</Text>
          <View style={styles.timeContainer}>
            <Text style={styles.time}>{item.timestamp}</Text>
            <Text style={styles.chevron}>›</Text>
          </View>
        </View>
        <Text style={styles.messagePreview} numberOfLines={2}>
          {item.lastMessage}
        </Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity>
          <Text style={styles.headerButton}>Edit</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
        <TouchableOpacity>
          <ComposeIcon size={24} />
        </TouchableOpacity>
      </View>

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

      <FlatList
        data={filteredConversations}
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
    height: 44,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  headerButton: {
    color: '#007AFF',
    fontSize: 17,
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
