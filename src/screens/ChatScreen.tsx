import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  DeviceEventEmitter,
  Keyboard,
  Animated,
  Modal,
  useWindowDimensions,
  GestureResponderEvent,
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
import styles from './ChatScreen.scss';
import { useErrorBoundary } from 'react-error-boundary';

const formatChatMessageDate = (dateString: string) => {
  const date = new Date(dateString);
  const now = new Date();
  
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  
  const diffTime = today.getTime() - messageDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  
  if (diffDays === 0) {
    return timeStr;
  } else if (diffDays === 1) {
    return `Yesterday ${timeStr}`;
  } else if (diffDays < 7) {
    return `${date.toLocaleDateString([], { weekday: 'long' })} ${timeStr}`;
  } else {
    return `${date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}, ${timeStr}`;
  }
};

export const formatMetadataTimestamp = (timestamp: string | null | undefined) => {
  if (!timestamp) {
    return 'Unknown';
  }

  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return timestamp;
  }

  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export const buildMessageMetadata = (message: Message) => {
  const algoAddress = message.algoAddress ?? 'Unknown';

  if (message.sender === 'me') {
    return [
      { label: 'Algo address', value: algoAddress },
      {
        label: 'Sent',
        value: message.isPending ? '<pending>' : formatMetadataTimestamp(message.sentAt ?? message.timestamp),
      },
    ];
  }

  return [
    { label: 'Algo address', value: algoAddress },
    { label: 'Cipher', value: message.cipherSuite ?? 'Unknown' },
    { label: 'Timestamp', value: formatMetadataTimestamp(message.timestamp) },
  ];
};

const METADATA_POPOVER_MAX_WIDTH = 240;
const METADATA_POPOVER_EDGE_MARGIN = 16;
const METADATA_POPOVER_VERTICAL_GAP = 10;
const METADATA_POPOVER_BASE_HEIGHT = 20;
const METADATA_POPOVER_ROW_HEIGHT = 22;

type MetadataRow = ReturnType<typeof buildMessageMetadata>[number];

type MetadataPopoverLayoutInput = {
  anchorX: number;
  anchorY: number;
  isSentMessage: boolean;
  rowCount: number;
  viewportWidth: number;
  viewportHeight: number;
  topInset: number;
};

type MetadataPopoverLayout = {
  top: number;
  left: number;
};

const clamp = (value: number, minimum: number, maximum: number) => {
  if (minimum > maximum) {
    return minimum;
  }

  return Math.min(Math.max(value, minimum), maximum);
};

export const computeMetadataPopoverLayout = ({
  anchorX,
  anchorY,
  isSentMessage,
  rowCount,
  viewportWidth,
  viewportHeight,
  topInset,
}: MetadataPopoverLayoutInput): MetadataPopoverLayout => {
  const estimatedHeight = METADATA_POPOVER_BASE_HEIGHT + rowCount * METADATA_POPOVER_ROW_HEIGHT;
  const minLeft = METADATA_POPOVER_EDGE_MARGIN;
  const maxLeft = viewportWidth - METADATA_POPOVER_EDGE_MARGIN - METADATA_POPOVER_MAX_WIDTH;

  const preferredLeft = isSentMessage
    ? anchorX - METADATA_POPOVER_MAX_WIDTH + 24
    : anchorX - 20;

  const left = clamp(preferredLeft, minLeft, maxLeft);

  const preferredAboveTop = anchorY - estimatedHeight - METADATA_POPOVER_VERTICAL_GAP;
  const minTop = topInset + METADATA_POPOVER_EDGE_MARGIN;
  const maxTop = viewportHeight - METADATA_POPOVER_EDGE_MARGIN - estimatedHeight;

  let top = preferredAboveTop;
  if (top < minTop) {
    top = anchorY + METADATA_POPOVER_VERTICAL_GAP;
  }

  top = clamp(top, minTop, maxTop);

  return { top, left };
};

type MetadataPopoverState = {
  messageId: string;
  rows: MetadataRow[];
  top: number;
  left: number;
};

const ChatScreen = ({ route, navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const { handle, name } = route.params;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [natType, setNatType] = useState<string>('Unknown');
  const [myAlgoAddress, setMyAlgoAddress] = useState<string | null>(null);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [metadataPopover, setMetadataPopover] = useState<MetadataPopoverState | null>(null);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const { showBoundary } = useErrorBoundary();
  const inputRef = useRef<TextInput>(null);

  const invertedMessages = useMemo(() => [...messages].reverse(), [messages]);

  useEffect(() => {
    if (isSending) {
      Animated.loop(
        Animated.timing(progressAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: false,
        })
      ).start();
    } else {
      progressAnim.stopAnimation();
      progressAnim.setValue(0);
    }
  }, [isSending, progressAnim]);

  const fetchData = useCallback(async () => {
    try {
      const [messagesData, natTypeData, keypairStatus] = await Promise.all([
        client.getMessages(handle),
        client.getNatType(),
        client.getKeypairStatus(),
      ]);
      setMessages(messagesData);
      setNatType(natTypeData);
      setMyAlgoAddress(keypairStatus.address ?? null);
    } catch (error) {
      showBoundary(error);
    }
  }, [handle, showBoundary]);

  useEffect(() => {
    // Focus the input field when the screen appears
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 500);

    fetchData();

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));

    const subscription = DeviceEventEmitter.addListener('bingle:onMessage', () => {
      fetchData();
    });

    const listeningSubscription = DeviceEventEmitter.addListener('bingle:onListening', (event: { listening: boolean; nat_type: string }) => {
      if (event.nat_type) {
        setNatType(event.nat_type);
      }
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      subscription.remove();
      listeningSubscription.remove();
      clearTimeout(focusTimer);
    };
  }, [fetchData]);

  useEffect(() => {
    if (!metadataPopover) {
      return;
    }

    const messageStillExists = messages.some(message => message.id === metadataPopover.messageId);
    if (!messageStillExists) {
      setMetadataPopover(null);
    }
  }, [messages, metadataPopover]);

  const closeMetadataPopover = useCallback(() => {
    setMetadataPopover(null);
  }, []);

  const handleInfoPress = useCallback((item: Message, event: GestureResponderEvent) => {
    setMetadataPopover(previousPopover => {
      if (previousPopover?.messageId === item.id) {
        return null;
      }

      const rows = buildMessageMetadata(item);
      const layout = computeMetadataPopoverLayout({
        anchorX: event.nativeEvent.pageX,
        anchorY: event.nativeEvent.pageY,
        isSentMessage: item.sender === 'me',
        rowCount: rows.length,
        viewportWidth,
        viewportHeight,
        topInset: insets.top,
      });

      return {
        messageId: item.id,
        rows,
        top: layout.top,
        left: layout.left,
      };
    });
  }, [insets.top, viewportHeight, viewportWidth]);

  const handleSend = async () => {
    if (inputText.trim() && !isSending) {
      const textToSend = inputText.trim();
      const pendingMessageId = `pending-${Date.now()}`;

      const pendingMessage: Message = {
        id: pendingMessageId,
        text: textToSend,
        sender: 'me',
        timestamp: new Date().toISOString(),
        sentAt: null,
        isPending: true,
        algoAddress: myAlgoAddress,
        cipherSuite: null,
      };

      setInputText('');
      setIsSending(true);
      setMessages(prev => [...prev, pendingMessage]);
      
      try {
        await client.sendMessageToHandle(handle, textToSend);
        setMessages(prev => prev.map(message => (
          message.id === pendingMessageId
            ? {
                ...message,
                isPending: false,
                sentAt: new Date().toISOString(),
              }
            : message
        )));
        await fetchData();
      } catch (error) {
        setMessages(prev => prev.filter(message => message.id !== pendingMessageId));
        setInputText(textToSend); // Restore text on error
        showBoundary(error);
      } finally {
        setIsSending(false);
      }
    }
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const isMe = item.sender === 'me';
    
    // Inverted list: newest is at index 0, oldest is at messages.length - 1
    const prevMessage = invertedMessages[index + 1]; // Older message
    
    let showTimeHeader = false;
    if (!prevMessage) {
      showTimeHeader = true;
    } else {
      const currentTime = new Date(item.timestamp).getTime();
      const prevTime = new Date(prevMessage.timestamp).getTime();
      // Show header if gap > 30 minutes
      if (currentTime - prevTime > 30 * 60 * 1000) {
        showTimeHeader = true;
      }
    }

    return (
      <View>
        {showTimeHeader && (
          <Text style={styles.timeHeader}>{formatChatMessageDate(item.timestamp)}</Text>
        )}
        <View
          style={[
            styles.messageContainer,
            isMe ? styles.sentContainer : styles.receivedContainer,
          ]}
        >
          <View style={isMe ? styles.sentMessageWrapper : styles.receivedMessageWrapper}>
            <View
              style={[
                styles.bubble,
                isMe ? styles.sentBubble : styles.receivedBubble,
              ]}
            >
              <Text style={[styles.messageText, isMe ? styles.sentText : styles.receivedText]}>
                {item.text}
              </Text>
              <TouchableOpacity
                style={[styles.messageInfoButton, isMe ? styles.sentInfoButton : styles.receivedInfoButton]}
                onPress={(event) => handleInfoPress(item, event)}
              >
                <InfoIcon size={14} color="#8E8E93" />
              </TouchableOpacity>
            </View>
            <View style={[styles.tailCircle, styles.tailCircleMedium, isMe ? styles.sentTailMedium : styles.receivedTailMedium]} />
            <View style={[styles.tailCircle, styles.tailCircleSmall, isMe ? styles.sentTailSmall : styles.receivedTailSmall]} />
          </View>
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
          <Text style={styles.headerName} numberOfLines={1} ellipsizeMode="tail">{name}</Text>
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
        keyboardVerticalOffset={0}
      >
        <FlatList
          data={invertedMessages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={styles.thread}
          inverted
          contentContainerStyle={styles.threadContent}
          keyboardDismissMode="interactive"
        />

        <View style={[styles.inputToolbar, { paddingBottom: isKeyboardVisible ? 8 : insets.bottom + 8 }]}>
          <View style={styles.inputFieldContainer}>
            <TextInput
              ref={inputRef}
              style={styles.inputField}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Bingle message"
              multiline
              autoFocus={true}
              editable={!isSending}
            />
            <TouchableOpacity onPress={handleSend} disabled={!inputText.trim() || isSending}>
              <SendIcon
                size={24}
                color={inputText.trim() && !isSending ? '#32a87d' : '#C6C6C8'}
              />
            </TouchableOpacity>
            {isSending && (
              <View style={styles.progressBarContainer}>
                <Animated.View 
                  style={[
                    styles.progressBar, 
                    { 
                      width: progressAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }) 
                    }
                  ]} 
                />
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      {metadataPopover && (
        <Modal
          transparent
          visible
          animationType="none"
          onRequestClose={closeMetadataPopover}
        >
          <View style={styles.metadataModalRoot}>
            <TouchableOpacity
              style={styles.metadataOverlayBackdrop}
              activeOpacity={1}
              onPress={closeMetadataPopover}
            />
            <View
              style={[
                styles.metadataPopover,
                styles.metadataPopoverOverlay,
                {
                  top: metadataPopover.top,
                  left: metadataPopover.left,
                },
              ]}
            >
              {metadataPopover.rows.map(row => (
                <Text key={row.label} style={styles.metadataLine}>
                  <Text style={styles.metadataLabel}>{row.label}: </Text>
                  <Text style={styles.metadataValue}>{row.value}</Text>
                </Text>
              ))}
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

export default ChatScreen;
