import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from 'react';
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
  Alert,
  AppState,
  useWindowDimensions,
  GestureResponderEvent,
  Pressable,
} from 'react-native';
import type { AlertButton, TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BackIcon,
  InfoIcon,
  MenuIcon,
  SendIcon,
  AvatarPlaceholder,
  BingleIcon,
  ClockIcon,
} from '../components/Icons';
import {
  InfoBox,
  buildMessageMetadata,
  computeMetadataPopoverLayout,
  type MetadataRow,
} from '../components/InfoBox';
import {
  NatIndicator,
  ipv6Connected,
  natStatusAfterListening,
} from '../components/NatIndicator';
import CheckingForMessages from '../components/CheckingForMessages';
import HandleText from '../components/HandleText';
import {
  client,
  Message,
  type ListeningEvent,
  type NatStatus,
} from '../api/client';
import { loadContentFilter } from '../api/contentFilter';
import {
  getReportingConfig,
  isReportAccount,
  moderatorsMessageText,
} from '../api/report';
import { MODERATORS_NAME } from '../branding';
import { confirmAndBlock, isLocalBlockEnabled } from '../api/blocking';
import { APP_VERSION } from '../constants';
import styles from './ChatScreen.scss';
import { isCompactChatHeader } from './chatHeaderLayout';
import { useErrorBoundary } from 'react-error-boundary';
import { useAccount } from '../context/AccountContext';
import { useAppMenu } from '../hooks/useAppMenu';
import { useNudge } from '../context/NudgeContext';
import AppMenu from '../components/AppMenu';
import MessageActionSheet, {
  type MessageAction,
} from '../components/MessageActionSheet';
import { APP_NAME } from '../branding';
import { ACCENT_COLOR } from '../theme';

const formatChatMessageDate = (dateString: string) => {
  const date = new Date(dateString);
  const now = new Date();

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageDate = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );

  const diffTime = today.getTime() - messageDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  const timeStr = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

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

type MetadataPopoverState = {
  messageId: string;
  top: number;
  left: number;
};

// How long Send waits for the composer to blur before sending what it has.
const BLUR_WAIT_MS = 300;

// Whether two message lists hold the same messages with the same fields. A
// message's fields are all primitive values, so a shallow compare suffices.
const sameMessages = (a: Message[], b: Message[]) =>
  a.length === b.length &&
  a.every((message, i) => {
    const other = b[i];
    const keys = Object.keys(message) as (keyof Message)[];
    return (
      keys.length === Object.keys(other).length &&
      keys.every(key => message[key] === other[key])
    );
  });

// A reachability probe, where a rejection counts as unreachable.
const probe = async (check: () => Promise<boolean>) => {
  try {
    return await check();
  } catch {
    return false;
  }
};

const ChatScreen = ({ route, navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { width: viewportWidth, height: viewportHeight } =
    useWindowDimensions();
  const { handle, name } = route.params;
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [natStatus, setNatStatus] = useState<NatStatus>({
    nat_type: 'Unknown',
  });
  const [network, setNetwork] = useState<string | null>(null);
  // ACTIVE state comes from AccountContext (resolved once at startup); no per-fetch
  // keypair-status / blockchain read is needed here.
  const { isActive: isKeypairActive } = useAccount();
  // The on-screen keyboard's height, 0 while it's hidden. A floating keyboard, a
  // hardware keyboard's toolbar or a stylus toolbar (Android) reports little or no
  // height, so the bottom inset still applies (#42).
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isSending, setIsSending] = useState(false);
  // The back button sizes to its content; the right-hand column takes the
  // same width, so the name between them stays centred (bingle_ux_rn#42).
  const [backWidth, setBackWidth] = useState<number | undefined>(undefined);
  const [metadataPopover, setMetadataPopover] =
    useState<MetadataPopoverState | null>(null);
  // The long-press menu's actions while it shows on Android, or null.
  const [messageActions, setMessageActions] = useState<MessageAction[] | null>(
    null,
  );
  const [reportingEnabled, setReportingEnabled] = useState(false);
  const [blockEnabled, setBlockEnabled] = useState(false);
  // The build's report account: the moderators' conversation (#13), where
  // block and report make no sense and sent reports show as summaries.
  const [isModerators, setIsModerators] = useState(false);
  const progressAnim = useRef(new Animated.Value(0)).current;
  const { showBoundary } = useErrorBoundary();
  const inputRef = useRef<TextInputInstance>(null);
  // The composer text as last typed or set, readable after an await in
  // handleSend, where the inputText state it closed over is stale.
  const latestTextRef = useRef('');
  // Resolves the wait in commitPendingCorrection when the input blurs.
  const blurWaiterRef = useRef<(() => void) | null>(null);

  const invertedMessages = useMemo(() => [...messages].reverse(), [messages]);

  useEffect(() => {
    if (isSending) {
      Animated.loop(
        Animated.timing(progressAnim, {
          toValue: 1,
          duration: 1500,
          useNativeDriver: false,
        }),
      ).start();
    } else {
      progressAnim.stopAnimation();
      progressAnim.setValue(0);
    }
  }, [isSending, progressAnim]);

  const fetchData = useCallback(async () => {
    try {
      const [messagesData, natStatusData, networkData] = await Promise.all([
        client.getMessages(handle),
        client.getNatType(),
        client.getNetwork(),
      ]);
      // Keep the same list when nothing in it changed, so a poll for a pending
      // message doesn't re-render the screen or mark it read again (issue #30).
      setMessages(current =>
        sameMessages(current, messagesData) ? current : messagesData,
      );
      setNetwork(networkData);

      // getNatType() reports "Unknown" both at cold start and while UDP is
      // STUN-blocked by a connectivity outage. On WiFi loss the backend keeps
      // "listening" and never emits an onListening(false) we could key off, so
      // the indicator would otherwise sit on the ambiguous startup "Unknown"
      // state for the whole outage (issue bingle_ux_rn#2). Disambiguate: when the type is
      // still Unknown, probe reachability and show NoConnection if the transport
      // is actually down. A real NAT type (Restricted/…) is authoritative and
      // used as-is without the extra probe.
      //
      // Unknown with no transport route is not proof of an outage, though: on an
      // IPv6-only (NAT64) network STUN can fail while the relays and the
      // Algorand node still answer (issue bingle_ux_rn#204). So it is NoConnection only when
      // no Algorand read has succeeded either.
      //
      // A working IPv6 is authoritative too (issue #17), so an IPv6-only device
      // that works never shows "No connection". When the probe fails, an IPv6
      // still Unknown reads as NoConnection with IPv4, so the indicator shows
      // the outage.
      if (
        (natStatusData.nat_type ?? 'Unknown') === 'Unknown' &&
        !ipv6Connected(natStatusData.nat_type_v6)
      ) {
        const reachable =
          (await probe(() => client.networkAvailable(false))) ||
          (await probe(() => client.algorandReachable()));
        setNatStatus(
          reachable
            ? natStatusData
            : {
                ...natStatusData,
                nat_type: 'NoConnection',
                nat_type_v6:
                  natStatusData.nat_type_v6 === 'None'
                    ? 'None'
                    : 'NoConnection',
              },
        );
      } else {
        setNatStatus(natStatusData);
      }
    } catch (error) {
      showBoundary(error);
    }
  }, [handle, showBoundary]);

  const menu = useAppMenu(isKeypairActive, showBoundary);

  // Reading a conversation marks it read (issue bingle_ux_rn#180): when it opens or new
  // messages load while it's on screen, and when the user comes back to it
  // from another screen or the background. Not while the app is in the
  // background or another screen covers it.
  const markRead = useCallback(() => {
    if (
      AppState.currentState !== 'active' ||
      navigation.isFocused?.() === false
    ) {
      return;
    }
    client
      .markConversationRead(handle)
      .catch(error => console.info('Failed to mark conversation read:', error));
  }, [handle, navigation]);

  // The received messages, so the effect below runs when one arrives, not when
  // a sent message's status changes.
  const receivedIds = useMemo(
    () =>
      messages
        .filter(m => m.sender !== 'me')
        .map(m => m.id)
        .join('\n'),
    [messages],
  );

  useEffect(() => {
    markRead();
  }, [receivedIds, markRead]);

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener(
      'change',
      nextState => {
        if (nextState === 'active') {
          markRead();
        }
      },
    );
    const unsubscribeFocus = navigation.addListener?.('focus', markRead);
    return () => {
      appStateSubscription.remove();
      unsubscribeFocus?.();
    };
  }, [markRead, navigation]);

  useEffect(() => {
    // Focus the input field when the screen appears
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 500);

    fetchData();

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, event =>
      setKeyboardHeight(event?.endCoordinates?.height ?? 0),
    );
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));

    const subscription = DeviceEventEmitter.addListener(
      'bingle:onMessage',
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

    const messageStillExists = messages.some(
      message => message.id === metadataPopover.messageId,
    );
    if (!messageStillExists) {
      setMetadataPopover(null);
    }
  }, [messages, metadataPopover]);

  const closeMetadataPopover = useCallback(() => {
    setMetadataPopover(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getReportingConfig()
      .then(config => {
        if (!cancelled) {
          setReportingEnabled(config.enabled);
        }
      })
      .catch(e => console.warn('Failed to read reporting config:', e));
    isLocalBlockEnabled()
      .then(enabled => {
        if (!cancelled) {
          setBlockEnabled(enabled);
        }
      })
      .catch(e => console.warn('Failed to read blocking config:', e));
    isReportAccount(handle)
      .then(moderators => {
        if (!cancelled) {
          setIsModerators(moderators);
        }
      })
      .catch(e => console.warn('Failed to read the report handle:', e));
    return () => {
      cancelled = true;
    };
  }, [handle]);

  // Block and report aren't offered in the moderators' conversation.
  const canReport = reportingEnabled && !isModerators;
  const canBlock = blockEnabled && !isModerators;

  // Block this conversation's user (issue bingle_ux_rn#34), then leave the conversation.
  // Every message carries the peer's address, so any one identifies them.
  const handleBlock = useCallback(async () => {
    const address = messages.find(m => m.algoAddress)?.algoAddress ?? null;
    try {
      if (await confirmAndBlock(handle, address)) {
        navigation.goBack();
      }
    } catch (e) {
      console.warn('Failed to block user:', e);
      Alert.alert('Could not block', 'Please try again.');
    }
  }, [handle, messages, navigation]);

  const openInfo = useCallback(
    (item: Message, anchorX: number, anchorY: number) => {
      setMetadataPopover(previousPopover => {
        if (previousPopover?.messageId === item.id) {
          return null;
        }

        const rows = buildMessageMetadata(item);
        const layout = computeMetadataPopoverLayout({
          anchorX,
          anchorY,
          isSentMessage: item.sender === 'me',
          rowCount: rows.length,
          viewportWidth,
          viewportHeight,
          topInset: insets.top,
        });

        return {
          messageId: item.id,
          top: layout.top,
          left: layout.left,
        };
      });
    },
    [insets.top, viewportHeight, viewportWidth],
  );

  const handleInfoPress = useCallback(
    (item: Message, event: GestureResponderEvent) => {
      openInfo(item, event.nativeEvent.pageX, event.nativeEvent.pageY);
    },
    [openInfo],
  );

  // Long-press a received message: Info, plus Report (issue bingle_ux_rn#33) and Block
  // (issue bingle_ux_rn#34) when this build enables them. iOS shows them in an
  // Alert; Android, whose Alert lays them out in a row with no Cancel, in a sheet.
  const handleMessageLongPress = useCallback(
    (item: Message, event: GestureResponderEvent) => {
      const { pageX, pageY } = event.nativeEvent;
      if (!canReport && !canBlock) {
        openInfo(item, pageX, pageY);
        return;
      }
      const actions: MessageAction[] = [
        { label: 'Info', onPress: () => openInfo(item, pageX, pageY) },
      ];
      if (canReport) {
        actions.push({
          label: 'Report',
          destructive: true,
          onPress: () =>
            navigation.navigate('Report', { handle, messageId: item.id }),
        });
      }
      if (canBlock) {
        actions.push({
          label: 'Block',
          destructive: true,
          onPress: () => {
            handleBlock();
          },
        });
      }
      if (Platform.OS === 'android') {
        setMessageActions(actions);
        return;
      }
      const buttons: AlertButton[] = actions.map(action => ({
        text: action.label,
        style: action.destructive ? 'destructive' : 'default',
        onPress: action.onPress,
      }));
      buttons.push({ text: 'Cancel', style: 'cancel' });
      Alert.alert('Message', undefined, buttons, { cancelable: true });
    },
    [canBlock, canReport, handle, handleBlock, navigation, openInfo],
  );

  // Derive rows from the live message list so the popup reflects status
  // changes (e.g. a failure reason arriving) while it is open.
  const metadataRows = useMemo<MetadataRow[]>(() => {
    if (!metadataPopover) {
      return [];
    }

    const message = messages.find(m => m.id === metadataPopover.messageId);
    return message ? buildMessageMetadata(message) : [];
  }, [messages, metadataPopover]);

  const hasPendingMessages = useMemo(
    () => messages.some(m => m.isPending),
    [messages],
  );

  useEffect(() => {
    if (!hasPendingMessages) return;
    const timer = setInterval(fetchData, 2000);
    return () => clearInterval(timer);
  }, [hasPendingMessages, fetchData]);

  // The nudge-tap "checking for messages…" affordance (issue bingle_ux_rn#12), raised at the
  // app level and rendered below the header. The app-wide nudge state clears it
  // (issue bingle_ux_rn#100); a tap on the banner dismisses it.
  const { checkingForMessages, mailboxCheck, dismissCheckingForMessages } =
    useNudge();

  const setComposerText = (text: string) => {
    latestTextRef.current = text;
    setInputText(text);
  };

  // Tapping Send doesn't accept a pending iOS autocorrection; ending editing
  // does, and the corrected text arrives as a change before the blur. So blur,
  // wait for it, then refocus, and send the text as corrected (bingle_ux_rn#38).
  const commitPendingCorrection = async (): Promise<string> => {
    const input = inputRef.current;
    if (input?.isFocused()) {
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          blurWaiterRef.current = null;
          resolve();
        };
        const timer = setTimeout(done, BLUR_WAIT_MS);
        blurWaiterRef.current = done;
        input.blur();
      });
      input.focus();
    }
    return latestTextRef.current;
  };

  const handleSend = async () => {
    if (!inputText.trim() || isSending) {
      return;
    }
    setIsSending(true);
    const textToSend = (await commitPendingCorrection()).trim();
    if (!textToSend) {
      setIsSending(false);
      return;
    }
    // Outbound content filter (issue bingle_ux_rn#32): check the plaintext on-device before
    // it is encrypted and sent. A match is a hard block — nothing is sent or
    // queued, and the text stays in the composer so the user can edit it.
    try {
      // A blocked user can't be messaged (bingle_ux_rn#214). The chat may have been open
      // before the block was found, so check again at send time.
      if (await client.isBlocked(handle)) {
        Alert.alert('Message not sent', "This user can't be messaged.");
        setIsSending(false);
        return;
      }
      const net = await client.getNetwork().catch(() => null);
      const filter = await loadContentFilter(net);
      if (filter.check(textToSend).matched) {
        Alert.alert(
          'Message not sent',
          "This message contains language that isn't allowed. Please edit it and try again.",
        );
        setIsSending(false);
        return;
      }
    } catch (error) {
      setIsSending(false);
      showBoundary(error);
      return;
    }
    setComposerText('');
    try {
      // Always queue (bingle_ux_rn#43). Queuing returns at once and the message shows as a
      // pending bubble; the engine's sender delivers it, live or through the
      // Mailbox. A live send here blocked on the handle lookup, route and
      // handshake, over 20 s for a new chat.
      await client.queueMessage(handle, textToSend);
      await fetchData();
    } catch (error) {
      // A genuinely non-recoverable failure: restore the text and escalate.
      setComposerText(textToSend);
      showBoundary(error);
    } finally {
      setIsSending(false);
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
      const currentTime = new Date(item.sentAt).getTime();
      const prevTime = new Date(prevMessage.sentAt).getTime();
      // Show header if gap > 30 minutes
      if (currentTime - prevTime > 30 * 60 * 1000) {
        showTimeHeader = true;
      }
    }

    return (
      <View>
        {showTimeHeader && (
          <Text style={styles.timeHeader}>
            {formatChatMessageDate(item.sentAt)}
          </Text>
        )}
        <View
          style={[
            styles.messageContainer,
            isMe ? styles.sentContainer : styles.receivedContainer,
          ]}
        >
          <View
            style={
              isMe ? styles.sentMessageWrapper : styles.receivedMessageWrapper
            }
          >
            <Pressable
              style={[
                styles.bubble,
                isMe ? styles.sentBubble : styles.receivedBubble,
                isMe && item.isPending ? styles.pendingBubble : null,
              ]}
              onLongPress={
                isMe ? undefined : event => handleMessageLongPress(item, event)
              }
              testID={`message-bubble-${item.id}`}
            >
              <Text
                style={[
                  styles.messageText,
                  isMe ? styles.sentText : styles.receivedText,
                ]}
              >
                {isModerators ? moderatorsMessageText(item.text) : item.text}
              </Text>
              <TouchableOpacity
                style={[
                  styles.messageInfoButton,
                  isMe ? styles.sentInfoButton : styles.receivedInfoButton,
                ]}
                onPress={event => handleInfoPress(item, event)}
              >
                <InfoIcon
                  size={14}
                  color={item.failureReason ? '#000000' : '#8E8E93'}
                  fill={item.failureReason ? '#FF3B30' : 'none'}
                />
              </TouchableOpacity>
            </Pressable>
            <View
              style={[
                styles.tailCircle,
                styles.tailCircleMedium,
                isMe ? styles.sentTailMedium : styles.receivedTailMedium,
              ]}
            />
            <View
              style={[
                styles.tailCircle,
                styles.tailCircleSmall,
                isMe ? styles.sentTailSmall : styles.receivedTailSmall,
              ]}
            />
          </View>
        </View>
        {isMe && item.isPending && !item.failureReason && (
          <View style={styles.messageStatusContainer}>
            <ClockIcon size={11} color="#8E8E93" />
            <Text style={styles.messageStatusPending}>Sending</Text>
          </View>
        )}
      </View>
    );
  };

  // Computed outside JSX: the padding is inherently dynamic (keyboard + safe-area
  // inset), so it cannot live in the .scss module; hoisting it also keeps the
  // literal out of the JSX style prop that the no-inline-styles gate inspects.
  // The inset is dropped only when the keyboard covers it.
  const keyboardCoversInset =
    keyboardHeight > 0 && keyboardHeight >= insets.bottom;
  const inputToolbarStyle = {
    paddingBottom: keyboardCoversInset ? 8 : insets.bottom + 8,
  };
  // On Android in landscape a docked keyboard leaves little height, so the header
  // drops the avatar and the network and version row to show more of the thread (#42).
  const compactHeader = isCompactChatHeader({
    os: Platform.OS,
    width: viewportWidth,
    height: viewportHeight,
    keyboardCoversInset,
  });

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Custom Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          onLayout={event => setBackWidth(event.nativeEvent.layout.width)}
        >
          <BackIcon size={24} />
          <BingleIcon size={18} />
          <Text style={styles.backText}> {APP_NAME}</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          {!compactHeader && <AvatarPlaceholder size={30} />}
          <HandleText style={styles.headerName} testID="chat-header-name">
            {isModerators ? MODERATORS_NAME : name}
          </HandleText>
          {!compactHeader && (
            <View style={styles.headerSubtitleRow}>
              <Text
                style={styles.headerSubtitle}
                numberOfLines={1}
                testID="chat-network-label"
              >
                {network ?? ''}
              </Text>
              <Text
                style={styles.headerVersion}
                numberOfLines={1}
                testID="chat-version-label"
              >
                {APP_VERSION}
              </Text>
            </View>
          )}
        </View>
        <View style={[styles.headerRight, { width: backWidth }]}>
          <NatIndicator
            natType={natStatus.nat_type}
            natTypeV6={natStatus.nat_type_v6}
            ipFamilyInUse={natStatus.ip_family_in_use}
            ipv4ViaNat64={natStatus.ipv4_via_nat64}
            size={20}
          />
          <TouchableOpacity
            style={styles.menuButton}
            onPress={() => {
              if (!menu.isRestarting) {
                menu.setIsMenuVisible(previous => !previous);
              }
            }}
            testID="chat-header-menu-button"
          >
            <MenuIcon size={24} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Nudge-tap affordance: below the status row, above the messages (bingle_ux_rn#12). */}
      <CheckingForMessages
        visible={checkingForMessages}
        progress={mailboxCheck}
        onDismiss={dismissCheckingForMessages}
      />

      <KeyboardAvoidingView
        behavior="padding"
        style={styles.keyboardAvoidingView}
        keyboardVerticalOffset={0}
      >
        <FlatList
          data={invertedMessages}
          renderItem={renderMessage}
          keyExtractor={item => item.id}
          style={styles.thread}
          inverted
          contentContainerStyle={styles.threadContent}
          // Dragging the thread hides the keyboard. "interactive" is iOS-only: on
          // Android it does nothing, so the keyboard could only be hidden with
          // Back (#42).
          keyboardDismissMode={
            Platform.OS === 'ios' ? 'interactive' : 'on-drag'
          }
        />

        <View style={[styles.inputToolbar, inputToolbarStyle]}>
          <View style={styles.inputFieldContainer}>
            <TextInput
              ref={inputRef}
              style={styles.inputField}
              value={inputText}
              onChangeText={setComposerText}
              onBlur={() => blurWaiterRef.current?.()}
              placeholder={`${APP_NAME} message`}
              multiline
              autoFocus={true}
            />
            <TouchableOpacity
              onPress={handleSend}
              disabled={!inputText.trim() || isSending}
            >
              <SendIcon
                size={24}
                color={
                  inputText.trim() && !isSending ? ACCENT_COLOR : '#C6C6C8'
                }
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
                      }),
                    },
                  ]}
                />
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>

      <InfoBox
        visible={Boolean(metadataPopover)}
        rows={metadataRows}
        top={metadataPopover?.top ?? 0}
        left={metadataPopover?.left ?? 0}
        onDismiss={closeMetadataPopover}
      />

      <MessageActionSheet
        actions={messageActions}
        bottomInset={insets.bottom}
        onClose={() => setMessageActions(null)}
      />

      <AppMenu
        menu={menu}
        topOffset={insets.top + 44}
        testIDPrefix="chat"
        onSettings={() => navigation.navigate('Settings')}
        onAbout={() => navigation.navigate('About')}
        onDeleteAccount={
          client.canDeleteAccount()
            ? () => navigation.navigate('DeleteAccount')
            : undefined
        }
        onBlock={canBlock ? handleBlock : undefined}
        blockLabel={`Block ${handle}`}
      />
    </View>
  );
};

export default ChatScreen;
