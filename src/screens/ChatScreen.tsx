import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  DeviceEventEmitter,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BackIcon,
  InfoIcon,
  SendIcon,
  AvatarPlaceholder,
  BingleIcon,
} from '../components/Icons';
import { NatIndicator } from '../components/NatIndicator';
import { client, Message } from '../api/client';
import { useErrorBoundary } from 'react-error-boundary';

const ChatScreen = ({ route, navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { handle, name } = route.params;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [natType, setNatType] = useState<string>('Unknown');
  const { showBoundary } = useErrorBoundary();
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    // Focus the input field when the screen appears
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 500);

    const fetchData = async () => {
      try {
        const [messagesData, natTypeData] = await Promise.all([
          client.getMessages(handle),
          client.getNatType(),
        ]);
        setMessages(messagesData);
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
      clearTimeout(focusTimer);
    };
  }, [handle, showBoundary]);

  const handleSend = async () => {
    if (inputText.trim()) {
      try {
        await client.sendMessageToHandle(handle, inputText);
        const newMessage: Message = {
          id: Date.now().toString(),
          text: inputText,
          sender: 'me',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages([...messages, newMessage]);
        setInputText('');
      } catch (error) {
        showBoundary(error);
      }
    }
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const isMe = item.sender === 'me';
    return (
      <View
        style={[
          styles.messageContainer,
          isMe ? styles.sentContainer : styles.receivedContainer,
        ]}
      >
        <View
          style={[
            styles.bubble,
            isMe ? styles.sentBubble : styles.receivedBubble,
          ]}
        >
          <Text style={[styles.messageText, isMe ? styles.sentText : styles.receivedText]}>
            {item.text}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Custom Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} />
          <BingleIcon size={18} />
          <Text style={styles.backText}> Bingle</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <AvatarPlaceholder size={30} />
          <Text style={styles.headerName}>{name}</Text>
        </View>
        <View style={styles.headerRight}>
          <NatIndicator natType={natType} size={20} />
          <TouchableOpacity style={styles.infoButton}>
            <InfoIcon size={24} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoidingView}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <FlatList
          data={[...messages].reverse()} // Reverse for inverted FlatList
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={styles.thread}
          inverted
          contentContainerStyle={styles.threadContent}
          keyboardDismissMode="interactive"
        />

        <View style={[styles.inputToolbar, { paddingBottom: insets.bottom + 8 }]}>
          <View style={styles.inputFieldContainer}>
            <TextInput
              ref={inputRef}
              style={styles.inputField}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Bingle message"
              multiline
              autoFocus={true}
            />
            <TouchableOpacity onPress={handleSend} disabled={!inputText.trim()}>
              <SendIcon
                size={24}
                color={inputText.trim() ? '#007AFF' : '#C6C6C8'}
              />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  keyboardAvoidingView: {
    flex: 1,
  },
  header: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: '#C6C6C8',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 140,
  },
  backText: {
    color: '#007AFF',
    fontSize: 17,
    marginLeft: -4,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerName: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: 140,
  },
  infoButton: {
    marginLeft: 8,
  },
  thread: {
    flex: 1,
  },
  threadContent: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  messageContainer: {
    marginVertical: 2,
    flexDirection: 'row',
    width: '100%',
  },
  sentContainer: {
    justifyContent: 'flex-end',
  },
  receivedContainer: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '75%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  sentBubble: {
    backgroundColor: '#007AFF',
    borderBottomRightRadius: 4,
  },
  receivedBubble: {
    backgroundColor: '#E5E5EA',
    borderBottomLeftRadius: 4,
  },
  messageText: {
    fontSize: 17,
  },
  sentText: {
    color: '#FFFFFF',
  },
  receivedText: {
    color: '#000000',
  },
  inputToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    backgroundColor: '#F9F9F9',
    borderTopWidth: 0.5,
    borderTopColor: '#C6C6C8',
  },
  inputFieldContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C6C6C8',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginLeft: 4,
  },
  inputField: {
    flex: 1,
    fontSize: 17,
    paddingVertical: 0,
    marginRight: 8,
    maxHeight: 100,
  },
});

export default ChatScreen;
