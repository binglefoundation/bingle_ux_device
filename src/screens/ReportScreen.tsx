import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon } from '../components/Icons';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useWindowTop } from '../hooks/useWindowTop';
import { client, Message } from '../api/client';
import {
  buildReportPayload,
  checkReportAllowed,
  describeReport,
  getReportingConfig,
  loadReportLog,
  REPORT_CATEGORIES,
  ReportBlockedError,
  reportBlockMessage,
  ReportCategory,
  Reporter,
  sendReport,
} from '../api/report';
import { BLOCK_DESCRIPTION, isLocalBlockEnabled } from '../api/blocking';
import { TERMS_TITLE } from '../legal/terms';
import styles from './ReportScreen.scss';
import { ACCENT_COLOR } from '../theme';

// Wording aligned with the Terms of Use (src/legal/terms.ts, issue bingle_ux_rn#35).
const CONTEXT_NOTICE =
  'Include the messages just before this one (at least the last 5, or the last 5 minutes). This shares more of your conversation, including your own messages, with Bingle moderators.';
const EULA_WARNING = `Filing a report you know to be false, or filing reports maliciously or to harass another user, is a breach of the ${TERMS_TITLE}.`;
const ACK_TITLE = 'Report sent';
const ACK_BODY =
  'Thank you. Bingle moderators will review your report against the Community Guidelines.';

type Step = 'compose' | 'review';

/**
 * Report a received message (issue bingle_ux_rn#33): choose a reason, optionally describe
 * it and include conversation context, then review the full report before it is
 * sent to the build's report handle. When local blocking is enabled the sender
 * is also blocked, unless the reporter opts out (issue bingle_ux_rn#82).
 */
const ReportScreen = ({ route, navigation }: any) => {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const windowTop = useWindowTop(navigation);
  const { handle, messageId } = route.params as {
    handle: string;
    messageId: string;
  };

  const [loading, setLoading] = useState(true);
  const [network, setNetwork] = useState<string | null>(null);
  const [reportHandle, setReportHandle] = useState<string | null>(null);
  const [reporter, setReporter] = useState<Reporter | null>(null);
  const [conversation, setConversation] = useState<Message[]>([]);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [blockEnabled, setBlockEnabled] = useState(false);

  const [step, setStep] = useState<Step>('compose');
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [details, setDetails] = useState('');
  const [includeContext, setIncludeContext] = useState(false);
  const [blockSender, setBlockSender] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [config, net, status, messages, canBlock] = await Promise.all([
          getReportingConfig(),
          client.getNetwork().catch(() => null),
          client.getKeypairStatus(),
          client.getMessages(handle),
          isLocalBlockEnabled().catch(() => false),
        ]);
        if (cancelled) {
          return;
        }
        const log = await loadReportLog(net);
        const block = checkReportAllowed(log, messageId);
        setNetwork(net);
        setBlockEnabled(canBlock);
        setReportHandle(config.reportHandle);
        setReporter({
          handle: status.handle ?? '',
          address: status.address ?? null,
        });
        setConversation(messages);
        if (!config.enabled) {
          setBlocked('Reporting is not available in this build.');
        } else if (!messages.some(m => m.id === messageId)) {
          setBlocked('This message is no longer available.');
        } else if (block) {
          setBlocked(reportBlockMessage(block));
        }
      } catch (e) {
        console.warn('Failed to prepare report:', e);
        if (!cancelled) {
          setBlocked('Could not prepare the report. Please try again.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [handle, messageId]);

  const message = useMemo(
    () => conversation.find(m => m.id === messageId) ?? null,
    [conversation, messageId],
  );

  const detailsRequired = category === 'other';
  const canReview =
    category !== null && (!detailsRequired || details.trim().length > 0);

  const payload = useMemo(() => {
    if (step !== 'review' || !message || !reporter || !category) {
      return null;
    }
    return buildReportPayload({
      reporter,
      reportedHandle: handle,
      message,
      conversation,
      category,
      details,
      includeContext,
    });
  }, [
    step,
    message,
    reporter,
    category,
    handle,
    conversation,
    details,
    includeContext,
  ]);

  const onSend = async () => {
    if (!payload || !reportHandle || sending) {
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendReport(network, reportHandle, payload);
    } catch (e) {
      if (e instanceof ReportBlockedError) {
        setBlocked(e.message);
      } else {
        console.warn('Failed to send report:', e);
        setError('Could not send the report. Please try again.');
      }
      setSending(false);
      return;
    }

    // The report is queued, so Send stays disabled from here on. The block is
    // local-only and runs after the report, so a failed report blocks nobody
    // and a failed block never re-sends the report.
    if (blockEnabled && blockSender) {
      try {
        await client.blockUser(handle, message?.algoAddress ?? null);
      } catch (blockError) {
        console.warn('Failed to block user:', blockError);
        Alert.alert(
          ACK_TITLE,
          `Your report was sent, but ${handle} could not be blocked. You can block them from the chat menu.`,
          [{ text: 'OK', onPress: () => navigation.goBack() }],
        );
        return;
      }
      // The blocked conversation is hidden, so return to the conversation list.
      Alert.alert(ACK_TITLE, `${ACK_BODY} ${handle} is blocked.`, [
        { text: 'OK', onPress: () => navigation.popToTop() },
      ]);
      return;
    }

    Alert.alert(ACK_TITLE, ACK_BODY, [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  };

  const renderCompose = () => (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Reason</Text>
        {REPORT_CATEGORIES.map(option => (
          <TouchableOpacity
            key={option.id}
            style={styles.optionRow}
            onPress={() => setCategory(option.id)}
            testID={`report-category-${option.id}`}
          >
            <View style={styles.optionRadio}>
              {category === option.id ? (
                <View style={styles.optionRadioDot} />
              ) : null}
            </View>
            <Text style={styles.rowLabel}>{option.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          {detailsRequired ? 'Details (required)' : 'Details (optional)'}
        </Text>
        <TextInput
          style={styles.detailsInput}
          value={details}
          onChangeText={setDetails}
          placeholder="Describe what you object to"
          multiline
          maxLength={1000}
          testID="report-details-input"
        />
      </View>

      <View style={styles.section}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleLabelColumn}>
            <Text style={styles.rowLabel}>Include conversation context</Text>
            <Text style={styles.rowDescription}>{CONTEXT_NOTICE}</Text>
          </View>
          <Switch
            value={includeContext}
            onValueChange={setIncludeContext}
            trackColor={{ true: ACCENT_COLOR }}
            testID="report-context-switch"
          />
        </View>
      </View>

      {blockEnabled ? (
        <View style={styles.section}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleLabelColumn}>
              <Text style={styles.rowLabel}>{`Block ${handle}`}</Text>
              <Text style={styles.rowDescription}>{BLOCK_DESCRIPTION}</Text>
            </View>
            <Switch
              value={blockSender}
              onValueChange={setBlockSender}
              trackColor={{ true: ACCENT_COLOR }}
              testID="report-block-switch"
            />
          </View>
        </View>
      ) : null}
    </>
  );

  const renderReview = () => (
    <>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your report</Text>
        <View style={styles.reviewBox}>
          <Text style={styles.reviewText} testID="report-review-text">
            {payload ? describeReport(payload, includeContext) : ''}
          </Text>
        </View>
        {blockEnabled ? (
          <Text style={styles.rowDescription} testID="report-block-summary">
            {blockSender
              ? `${handle} will be blocked on this device.`
              : `${handle} will not be blocked.`}
          </Text>
        ) : null}
        <Text style={styles.warning}>{EULA_WARNING}</Text>
      </View>
    </>
  );

  // What still blocks moving on from the compose step, shown above the button.
  const composeHint =
    category === null
      ? 'Choose a reason to continue.'
      : detailsRequired && details.trim().length === 0
        ? 'Add details to continue.'
        : null;

  // The step's action, pinned below the scrolling form so it is always visible.
  const renderFooter = () => (
    <View style={[styles.footer, footerPadding]}>
      {step === 'compose' ? (
        <>
          {composeHint ? (
            <Text style={styles.footerHint} testID="report-hint">
              {composeHint}
            </Text>
          ) : null}
          <TouchableOpacity
            style={[styles.button, !canReview && styles.buttonDisabled]}
            disabled={!canReview}
            onPress={() => setStep('review')}
            testID="report-review-button"
          >
            <Text style={styles.buttonText}>Next: review report</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <TouchableOpacity
            style={[styles.button, sending && styles.buttonDisabled]}
            disabled={sending}
            onPress={onSend}
            testID="report-send-button"
          >
            <Text style={styles.buttonText}>Send report</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.linkButton}
            disabled={sending}
            onPress={() => setStep('compose')}
            testID="report-edit-button"
          >
            <Text style={styles.linkButtonText}>Edit</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  // Computed outside JSX: the padding depends on the safe-area inset, so it
  // cannot live in the .scss module. A keyboard that covers the inset drops it,
  // which leaves the form more room on a short screen, such as a tablet in
  // landscape (#42). It holds on iOS too: with the sheet's offset given to
  // KeyboardAvoidingView (#79), the footer meets the keyboard's top, and the
  // keyboard's height already covers the home indicator.
  const keyboardCoversInset =
    keyboardHeight > 0 && keyboardHeight >= insets.bottom;
  const footerPadding = {
    paddingBottom: keyboardCoversInset ? 12 : insets.bottom + 12,
  };

  return (
    <View
      ref={windowTop.ref}
      onLayout={windowTop.onLayout}
      style={[styles.container, { paddingTop: insets.top }]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          testID="report-cancel-button"
        >
          <BackIcon size={24} />
          <Text style={styles.backText}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Report message</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={ACCENT_COLOR} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.body}
          behavior="padding"
          keyboardVerticalOffset={windowTop.top}
          testID="report-keyboard-avoiding"
        >
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
          >
            {blocked ? (
              <Text style={styles.error} testID="report-blocked">
                {blocked}
              </Text>
            ) : (
              <>
                {error ? (
                  <Text style={styles.error} testID="report-error">
                    {error}
                  </Text>
                ) : null}
                {step === 'compose' ? renderCompose() : renderReview()}
              </>
            )}
          </ScrollView>
          {blocked ? null : renderFooter()}
        </KeyboardAvoidingView>
      )}
    </View>
  );
};

export default ReportScreen;
