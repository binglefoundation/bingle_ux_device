import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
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
import styles from './ChatScreen.scss';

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

export default ChatScreen;
