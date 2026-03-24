import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  BackIcon,
  InfoIcon,
  CameraIcon,
  AttachmentIcon,
  SendIcon,
  AvatarPlaceholder,
} from '../components/Icons';
import { Conversation, Message } from '../mockData';

const ChatScreen = ({ route, navigation }: any) => {
  const { conversation }: { conversation: Conversation } = route.params;
  const [messages, setMessages] = useState<Message[]>(conversation.messages);
  const [inputText, setInputText] = useState('');

  const handleSend = () => {
    if (inputText.trim()) {
      const newMessage: Message = {
        id: Date.now().toString(),
        text: inputText,
        sender: 'me',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages([...messages, newMessage]);
      setInputText('');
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
    <SafeAreaView style={styles.container}>
      {/* Custom Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} />
          <Text style={styles.backText}>Messages</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <AvatarPlaceholder size={30} />
          <Text style={styles.headerName}>{conversation.name}</Text>
        </View>
        <TouchableOpacity style={styles.infoButton}>
          <InfoIcon size={24} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.keyboardAvoidingView}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <FlatList
          data={[...messages].reverse()} // Reverse for inverted FlatList
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={styles.thread}
          inverted
          contentContainerStyle={styles.threadContent}
        />

        <View style={styles.inputToolbar}>
          <TouchableOpacity style={styles.inputAction}>
            <CameraIcon size={24} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.inputAction}>
            <AttachmentIcon size={24} />
          </TouchableOpacity>
          <View style={styles.inputFieldContainer}>
            <TextInput
              style={styles.inputField}
              value={inputText}
              onChangeText={setInputText}
              placeholder=""
              multiline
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
    </SafeAreaView>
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
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: '#C6C6C8',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 100,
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
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  infoButton: {
    width: 100,
    alignItems: 'flex-end',
    paddingRight: 8,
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
  inputAction: {
    paddingHorizontal: 6,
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
