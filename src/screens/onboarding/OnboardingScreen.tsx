// The app-store onboarding screens (issue bingle_ux_rn#89), rendering the OnboardingController's state. The
// copy says "account" and "recovery phrase", never crypto terms.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_NAME } from '../../branding';
import { BingleIcon } from '../../components/Icons';
import { KeySyncChoice } from '../../components/KeySyncChoice';
import type {
  HandleCheck,
  InviteError,
  OnboardingController,
  OnboardingNotice,
  OnboardingState,
} from '../../onboarding/OnboardingController';
import type { OnboardingStep } from '../../onboarding/onboardingStep';
import styles from './Onboarding.scss';

// How long typing pauses before the handle's availability is checked.
export const HANDLE_CHECK_DELAY_MS = 400;

type Of<S extends OnboardingState['screen']> = Extract<
  OnboardingState,
  { screen: S }
>;

interface ViewProps<S extends OnboardingState['screen']> {
  readonly state: Of<S>;
  readonly controller: OnboardingController;
}

const Button = ({
  title,
  onPress,
  disabled = false,
  busy = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID: string;
}) => (
  <TouchableOpacity
    style={[styles.button, (disabled || busy) && styles.buttonDisabled]}
    onPress={onPress}
    disabled={disabled || busy}
    testID={testID}
  >
    {busy ? (
      <ActivityIndicator color="#fff" />
    ) : (
      <Text style={styles.buttonText}>{title}</Text>
    )}
  </TouchableOpacity>
);

const Link = ({
  title,
  onPress,
  disabled = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) => (
  <TouchableOpacity
    style={styles.linkButton}
    onPress={onPress}
    disabled={disabled}
    testID={testID}
  >
    <Text style={styles.linkText}>{title}</Text>
  </TouchableOpacity>
);

const Message = ({
  testID,
  title,
  description,
  children,
}: {
  testID: string;
  title: string;
  description: string;
  children?: React.ReactNode;
}) => (
  <View style={styles.section} testID={testID}>
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.description}>{description}</Text>
    {children}
  </View>
);

const Progress = ({
  testID,
  title,
  description,
}: {
  testID: string;
  title: string;
  description: string;
}) => (
  <Message testID={testID} title={title} description={description}>
    <ActivityIndicator size="large" style={styles.spinner} />
  </Message>
);

// Why onboarding is back at its first screen, if it was sent back.
const NoticeText = ({ notice }: { notice?: OnboardingNotice }) =>
  notice === 'unregisteredPhrase' ? (
    <Text style={styles.errorText} testID="onboarding-notice">
      No account uses that recovery phrase on this network. Check the words, or
      create a new account.
    </Text>
  ) : null;

const WelcomeView = ({ state, controller }: ViewProps<'welcome'>) => (
  <View style={styles.section} testID="onboarding-welcome">
    <Text style={styles.title}>Welcome to {APP_NAME}</Text>
    <NoticeText notice={state.notice} />
    {state.platform === 'android' && (
      <Text style={styles.description}>
        {state.mode === 'beta'
          ? 'Free during beta, with your invite code.'
          : `Joining ${APP_NAME} costs a one-time price, or is free with an invite.`}
      </Text>
    )}
    <Button
      title="Create an account"
      onPress={() => controller.createAccount()}
      testID="onboarding-create"
    />
    <Link
      title="I already have an account"
      onPress={() => controller.openRestore()}
      testID="onboarding-restore"
    />
  </View>
);

const RestoreFirstView = ({ state, controller }: ViewProps<'restoreFirst'>) => (
  <Message
    testID="onboarding-restore-first"
    title="Welcome back"
    description={`If you've used ${APP_NAME} before, restore your account with its recovery phrase.`}
  >
    <NoticeText notice={state.notice} />
    <Button
      title="Restore account"
      onPress={() => controller.openRestore()}
      testID="onboarding-restore"
    />
    <Link
      title="I'm new here"
      onPress={() => controller.createAccount()}
      testID="onboarding-create"
    />
  </Message>
);

const RestoreView = ({ state, controller }: ViewProps<'restore'>) => {
  const [phrase, setPhrase] = useState('');
  return (
    <View style={styles.section} testID="onboarding-restore-page">
      <Text style={styles.title}>Restore account</Text>
      <Text style={styles.description}>
        Enter the 25-word recovery phrase of your {APP_NAME} account.
      </Text>
      <TextInput
        style={styles.phraseInput}
        placeholder="word1 word2 … word25"
        placeholderTextColor="#8E8E93"
        value={phrase}
        onChangeText={setPhrase}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType="none"
        multiline
        textAlignVertical="top"
        editable={!state.busy}
        testID="onboarding-restore-input"
      />
      {state.error !== null && (
        <Text style={styles.errorText}>{state.error}</Text>
      )}
      {state.keySync !== null && (
        <KeySyncChoice
          sync={state.keySync}
          onChange={sync => controller.setKeySync(sync)}
          disabled={state.busy}
          testID="onboarding-restore-key-sync"
        />
      )}
      <Button
        title="Restore"
        onPress={() => controller.restore(phrase)}
        disabled={phrase.trim().length === 0}
        busy={state.busy}
        testID="onboarding-restore-submit"
      />
      <Link
        title="Cancel"
        onPress={() => controller.cancelRestore()}
        disabled={state.busy}
        testID="onboarding-restore-cancel"
      />
    </View>
  );
};

const handleCheckText = (check: HandleCheck): string | null => {
  switch (check) {
    case 'checking':
      return 'Checking…';
    case 'available':
      return 'Available';
    case 'unavailable':
      return 'That handle is taken.';
    case 'invalid':
      return 'Use letters and numbers, up to 64 characters.';
    case 'error':
      return "Couldn't check that handle right now.";
    case 'idle':
      return null;
  }
};

const ChooseHandleView = ({ state, controller }: ViewProps<'chooseHandle'>) => {
  const { handle } = state;
  useEffect(() => {
    if (handle.trim().length === 0) {
      return;
    }
    const timer = setTimeout(
      () => controller.checkHandle(handle),
      HANDLE_CHECK_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [controller, handle]);
  const checkText = handleCheckText(state.check);
  const blocked =
    handle.trim().length === 0 ||
    state.check === 'unavailable' ||
    state.check === 'invalid';
  return (
    <View style={styles.section} testID="onboarding-choose-handle">
      <Text style={styles.title}>Choose your handle</Text>
      {state.error === 'lost' ? (
        <Text style={styles.description} testID="onboarding-handle-lost">
          Someone registered that handle just before you. Choose another one;
          there's no extra cost.
        </Text>
      ) : (
        <Text style={styles.description}>
          Your handle is how people find you on {APP_NAME}.
        </Text>
      )}
      <TextInput
        style={styles.input}
        placeholder="e.g. alice"
        value={handle}
        onChangeText={value => controller.editHandle(value)}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType="none"
        editable={!state.busy}
        testID="onboarding-handle-input"
      />
      {checkText !== null && (
        <Text
          style={[
            styles.checkText,
            state.check === 'available' && styles.checkGood,
          ]}
          testID="onboarding-handle-check"
        >
          {checkText}
        </Text>
      )}
      <Button
        title="Continue"
        onPress={() => controller.submitHandle()}
        disabled={blocked}
        busy={state.busy}
        testID="onboarding-handle-continue"
      />
      {!state.recovering && (
        <Link
          title="Back"
          onPress={() => controller.back()}
          disabled={state.busy}
          testID="onboarding-back"
        />
      )}
    </View>
  );
};

const inviteErrorText = (error: InviteError, state: Of<'invite'>): string => {
  switch (error) {
    case 'invalid':
      return "That invite code isn't valid. Check it and try again.";
    case 'unavailable':
      return 'That invite code has already been used.';
    case 'capReached':
      return state.platform === 'android' && state.mode === 'beta'
        ? 'Beta places are all taken right now.'
        : "Free invites aren't available right now.";
    case 'cancelled':
      return 'The purchase was cancelled. Your handle is still held for you.';
    case 'purchaseUnavailable':
      return "The store couldn't complete the purchase. Try again.";
  }
};

const inviteHeading = (state: Of<'invite'>): [string, string] => {
  if (state.reason === 'capReached') {
    return [
      'Free places are taken',
      'Free sign-up is full right now. If you have an invite code, enter it to register.',
    ];
  }
  if (state.mode === 'beta') {
    return ['Free during beta', 'Enter your invite code to join the beta.'];
  }
  if (state.paywall) {
    return [`Get ${APP_NAME}`, 'Have an invite? Enter the code to join free.'];
  }
  return ['Your invite code', 'Enter your invite code to join.'];
};

const InviteView = ({ state, controller }: ViewProps<'invite'>) => {
  const [title, description] = inviteHeading(state);
  return (
    <View style={styles.section} testID="onboarding-invite">
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      <TextInput
        style={styles.input}
        placeholder="BNGL-XXXX-XXXX"
        value={state.code}
        onChangeText={value => controller.editInvite(value)}
        autoCapitalize="characters"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
        textContentType="none"
        editable={!state.busy}
        testID="onboarding-invite-input"
      />
      {state.error !== null && (
        <Text style={styles.errorText} testID="onboarding-invite-error">
          {inviteErrorText(state.error, state)}
        </Text>
      )}
      <Button
        title="Use invite"
        onPress={() => controller.submitInvite()}
        disabled={state.code.trim().length === 0}
        busy={state.busy}
        testID="onboarding-invite-submit"
      />
      {state.paywall && (
        <View style={styles.section} testID="onboarding-paywall">
          <View style={styles.divider} />
          {state.price === null ? (
            <Text style={styles.note}>
              The store isn't available right now.
            </Text>
          ) : (
            <Button
              title={`Get ${APP_NAME} for ${state.price}`}
              onPress={() => controller.buy()}
              busy={state.busy}
              testID="onboarding-buy"
            />
          )}
        </View>
      )}
      {state.reason === null && (
        <Link
          title="Back"
          onPress={() => controller.back()}
          disabled={state.busy}
          testID="onboarding-back"
        />
      )}
    </View>
  );
};

const BackupView = ({ state, controller }: ViewProps<'backup'>) => {
  const [answers, setAnswers] = useState<string[]>(() =>
    state.confirmIndexes.map(() => ''),
  );
  const skip = !state.mandatory && (
    <Link
      title="Skip for now"
      onPress={() => controller.skipBackup()}
      testID="onboarding-backup-skip"
    />
  );
  const mandatoryNote = state.mandatory && (
    <Text style={styles.note} testID="onboarding-backup-mandatory">
      Beta accounts must be backed up before you continue.
    </Text>
  );
  if (state.stage === 'show') {
    return (
      <View style={styles.section} testID="onboarding-backup">
        <Text style={styles.title}>Back up your recovery phrase</Text>
        <Text style={styles.description}>
          These {state.words.length} words are the only way to restore your
          account if you lose this device. Write them down and keep them safe.
        </Text>
        <View style={styles.words} testID="onboarding-backup-words">
          {state.words.map((word, index) => (
            <View style={styles.word} key={index}>
              <Text style={styles.wordText}>
                <Text style={styles.wordIndex}>{index + 1}. </Text>
                {word}
              </Text>
            </View>
          ))}
        </View>
        {state.keySync !== null && (
          <KeySyncChoice
            sync={state.keySync}
            onChange={sync => controller.setKeySync(sync)}
            testID="onboarding-backup-key-sync"
          />
        )}
        {mandatoryNote}
        <Button
          title="I've written it down"
          onPress={() => controller.confirmWritten()}
          testID="onboarding-backup-written"
        />
        {skip}
      </View>
    );
  }
  return (
    <View style={styles.section} testID="onboarding-backup-confirm">
      <Text style={styles.title}>Confirm your recovery phrase</Text>
      <Text style={styles.description}>
        Enter these words from your recovery phrase.
      </Text>
      {state.confirmIndexes.map((wordIndex, i) => (
        <React.Fragment key={wordIndex}>
          <Text style={styles.confirmLabel}>Word {wordIndex + 1}</Text>
          <TextInput
            style={styles.input}
            value={answers[i]}
            onChangeText={value =>
              setAnswers(current =>
                current.map((answer, j) => (j === i ? value : answer)),
              )
            }
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            testID={`onboarding-backup-word-${wordIndex + 1}`}
          />
        </React.Fragment>
      ))}
      {state.error && (
        <Text style={styles.errorText} testID="onboarding-backup-error">
          Those words don't match. Check your recovery phrase.
        </Text>
      )}
      {mandatoryNote}
      <Button
        title="Confirm"
        onPress={() => controller.confirmBackup(answers)}
        testID="onboarding-backup-confirm-submit"
      />
      <Link
        title="Show the phrase again"
        onPress={() => controller.showPhrase()}
        testID="onboarding-backup-show"
      />
      {skip}
    </View>
  );
};

const RestoreButton = ({
  controller,
}: {
  controller: OnboardingController;
}) => (
  <Button
    title="Restore account"
    onPress={() => controller.openRestore()}
    testID="onboarding-restore"
  />
);

const StateView = ({
  state,
  controller,
}: {
  state: OnboardingState;
  controller: OnboardingController;
}) => {
  switch (state.screen) {
    case 'loading':
    case 'done':
      return <ActivityIndicator size="large" style={styles.spinner} />;
    case 'unavailable':
      return (
        <Message
          testID="onboarding-unavailable"
          title={`Welcome to ${APP_NAME}`}
          description="Restore your account with its recovery phrase. Creating a new account isn't available in this build yet."
        >
          <RestoreButton controller={controller} />
        </Message>
      );
    case 'integrityFailure':
      return (
        <Message
          testID="onboarding-integrity-failure"
          title="This device can't be verified"
          description={`New ${APP_NAME} accounts can only be created on a device that can be verified, with ${APP_NAME} installed from the store. You can still restore an existing account.`}
        >
          <RestoreButton controller={controller} />
        </Message>
      );
    case 'restoreFirst':
      return <RestoreFirstView state={state} controller={controller} />;
    case 'welcome':
      return <WelcomeView state={state} controller={controller} />;
    case 'restore':
      return <RestoreView state={state} controller={controller} />;
    case 'chooseHandle':
      return <ChooseHandleView state={state} controller={controller} />;
    case 'invite':
      return <InviteView state={state} controller={controller} />;
    case 'purchasePending':
      return (
        <Progress
          testID="onboarding-purchase-pending"
          title="Waiting for approval"
          description="Your purchase is waiting for approval. Setup carries on as soon as it's complete."
        />
      );
    case 'settingUp':
      return (
        <Progress
          testID="onboarding-setting-up"
          title="Setting up your account"
          description="This takes a few seconds."
        />
      );
    case 'networkError':
      return (
        <Message
          testID="onboarding-network-error"
          title="Can't connect"
          description={`Check your connection and try again. Your progress is saved, so you can also come back later and ${APP_NAME} picks up where it left off.`}
        >
          <Button
            title="Try again"
            onPress={() => controller.retry()}
            testID="onboarding-retry"
          />
        </Message>
      );
    case 'failed':
      return state.reason === 'alreadyRegistered' ? (
        <Message
          testID="onboarding-already-registered"
          title="You already have an account"
          description={`This ${APP_NAME} install has already registered an account. Restore it with its recovery phrase.`}
        >
          <RestoreButton controller={controller} />
        </Message>
      ) : (
        <Message
          testID="onboarding-failed"
          title="Setup didn't finish"
          description="Your account wasn't set up. Try again."
        >
          <Button
            title="Try again"
            onPress={() => controller.startAgain()}
            testID="onboarding-start-again"
          />
        </Message>
      );
    case 'backup':
      // Keyed so the confirm answers reset for each new set of words.
      return (
        <BackupView
          key={state.confirmIndexes.join(',')}
          state={state}
          controller={controller}
        />
      );
  }
};

const StepIndicator = ({ step }: { step: OnboardingStep }) => (
  <View
    style={styles.steps}
    testID="onboarding-step"
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={`Step ${step.current} of ${step.total}`}
    accessibilityValue={{ min: 0, max: step.total, now: step.current }}
  >
    {Array.from({ length: step.total }, (_, index) => (
      <View
        key={index}
        style={[styles.stepSegment, index < step.current && styles.stepDone]}
      />
    ))}
  </View>
);

const OnboardingScreen = ({
  controller,
}: {
  controller: OnboardingController;
}) => {
  const insets = useSafeAreaInsets();
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const step = controller.getStep();
  useEffect(() => {
    controller.start();
  }, [controller]);
  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      {step !== null && <StepIndicator step={step} />}
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <BingleIcon size={60} />
          <StateView state={state} controller={controller} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default OnboardingScreen;
