import React, { useState, useEffect, useRef } from 'react';
import {
  StatusBar,
  useColorScheme,
  ActivityIndicator,
  DeviceEventEmitter,
  AppState,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ErrorBoundary } from 'react-error-boundary';

import ConversationListScreen from './src/screens/ConversationListScreen';
import ChatScreen from './src/screens/ChatScreen';
import NewMessageScreen from './src/screens/NewMessageScreen';
import AboutScreen from './src/screens/AboutScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import ReportScreen from './src/screens/ReportScreen';
import TermsScreen from './src/screens/TermsScreen';
import ActivationScreen from './src/screens/ActivationScreen';
import {
  type ApplicationBuildConfig,
  loadApplicationBuildConfig,
} from './src/api/applicationBuildConfig';
import OnboardingScreen from './src/screens/onboarding/OnboardingScreen';
import DeleteAccountScreen from './src/screens/DeleteAccountScreen';
import { createOnboarding } from './src/onboarding/createOnboarding';
import type { OnboardingController } from './src/onboarding/OnboardingController';
import { progressFile } from './src/onboarding/progressFile';
import ErrorScreen from './src/screens/ErrorScreen';
import BlockchainErrorScreen from './src/screens/BlockchainErrorScreen';
import UpgradeRequiredScreen from './src/screens/UpgradeRequiredScreen';
import KeySyncScreen from './src/screens/KeySyncScreen';
import StoredKeyScreen, { type StoredKey } from './src/screens/StoredKeyScreen';
import RestoredStateScreen from './src/screens/RestoredStateScreen';
import AgeCheckScreen from './src/screens/AgeCheckScreen';
import { ageRecordFile, blocksApp } from './src/api/ageAssurance';
import { useAgeCheck } from './src/hooks/useAgeCheck';
import { isProtectedDataAvailable } from './src/api/protectedData';
import { useProtectedData } from './src/hooks/useProtectedData';
import { BingleJsi } from 'react-native-bingle-jsi';
import { client, type ListeningEvent } from './src/api/client';
import { termsAcceptanceRequired } from './src/api/terms';
import { BingleIcon } from './src/components/Icons';
import { BLOCKCHAIN_RETRY_INTERVAL } from './src/constants';
import { AccountContext } from './src/context/AccountContext';
import { NudgeContext } from './src/context/NudgeContext';
import { usePushRegistration } from './src/hooks/usePushRegistration';
import { useNudgeTap } from './src/hooks/useNudgeTap';
import { useNetworkChange } from './src/hooks/useNetworkChange';
import { useUnreadBadge } from './src/hooks/useUnreadBadge';
import styles from './src/styles/App.scss';
import { ACCENT_COLOR } from './src/theme';

const Stack = createNativeStackNavigator();

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [isActivated, setIsActivated] = useState<boolean | null>(null);
  // The registered handle, resolved once we reach ACTIVE and then held in memory
  // (and shared via AccountContext) so screens never re-query keypair status.
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [_isListening, setIsListening] = useState<boolean>(false);
  const [blockchainError, setBlockchainError] = useState(false);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  // Whether the Terms of Use must be accepted before the app can be used
  // (issue bingle_ux_rn#35); null until resolved.
  const [termsRequired, setTermsRequired] = useState<boolean | null>(null);
  // The build config, whose funding mode (bingle_ux_rn#106) decides what activation shows.
  // The loader never rejects; a config it can't read is prepaid (fail closed).
  const [buildConfig, setBuildConfig] = useState<ApplicationBuildConfig | null>(
    null,
  );
  const fundingMode = buildConfig?.fundingMode ?? null;
  // An ACTIVE account whose app-store onboarding (bingle_ux_rn#89) hasn't finished: the
  // recovery phrase backup is outstanding, or the registration landed while the
  // app was offline. Onboarding resumes it before the inbox.
  const [onboardingPending, setOnboardingPending] = useState(false);
  // No iCloud Keychain choice is recorded for the account key (bingle_ux_rn#141): asked
  // before the inbox.
  const [keySyncPending, setKeySyncPending] = useState(false);
  // With no account, a key an earlier install left in the Keychain (bingle_ux_rn#141),
  // offered before onboarding until the user picks another account.
  const [storedKey, setStoredKey] = useState<StoredKey | null>(null);
  const storedKeyDeclinedRef = useRef(false);
  // A state file restored from a backup, which opens only with the recovery
  // phrase (bingle_ux_rn#142).
  const [restoredState, setRestoredState] = useState(false);
  const onboardingRef = useRef<OnboardingController | null>(null);
  const engineStartedRef = useRef(false);
  // Last seen AppState, so the lifecycle listener can tell a real
  // foreground/background transition from the transient 'inactive' flickers iOS
  // emits (app switcher, incoming call).
  const appStateRef = useRef(AppState.currentState);
  // Mirror of isActivated readable from event/timer callbacks without stale
  // closures, so we can tell an already-ACTIVE session from first-run.
  const isActivatedRef = useRef(isActivated);
  isActivatedRef.current = isActivated;

  // Once the account is ACTIVE, register this device's APNs token with the
  // notify gateway (issue bingle_ux_rn#10). No-ops until the native BingleApns module is
  // linked into the build. Waits for onboarding, so iOS's notification prompt
  // doesn't cover the recovery phrase (bingle_ux_rn#89).
  usePushRegistration(isActivated === true && !onboardingPending);

  // Tapping a content-free nudge (issue bingle_ux_rn#12) foregrounds the app and drives the
  // existing engine session to sync; this raises a "checking for messages…"
  // affordance, shared via NudgeContext so the Chat screen can render it below
  // its status row and clear it when a new message lands. Only meaningful once
  // ACTIVE.
  const nudge = useNudgeTap(isActivated === true);

  // Keep the app icon badge at the unread count (issue bingle_ux_rn#180) once ACTIVE.
  useUnreadBadge(isActivated === true);

  // The age check (#54), for a flavour with age restrictions: pending until the
  // build config is loaded.
  const ageCheck = useAgeCheck(
    buildConfig === null ? null : buildConfig.ageRestrictions,
  );

  // Tell the engine when the network changes (bingle_ux_rn#211), once ACTIVE, which is
  // when the engine is started.
  useNetworkChange(isActivated === true);

  // Wipe the state file's key as the device locks, and load a state file that
  // a locked launch couldn't open once it unlocks (bingle_ux_rn#142).
  useProtectedData(() => {
    if (isActivatedRef.current === null) {
      checkActivation();
    }
  });

  // Start the native engine once the keypair is ACTIVE. Idempotent so it is safe
  // to call from every path that reaches ACTIVE (initial launch and first-run
  // activation), and so overlapping status polls can't double-start it.
  const startEngine = async () => {
    if (engineStartedRef.current) {
      return;
    }
    engineStartedRef.current = true;
    try {
      console.log('Starting BingleJsi...');
      await BingleJsi.start();
      console.log('BingleJsi started.');
      // The lifecycle listener below only sees AppState changes, and on a cold
      // launch the app is already active, so no resume edge ever arrives. Kick
      // the engine's foreground work (store-and-forward Mailbox drain + backstop
      // poll) once now; foregrounding is idempotent, so a later resume is
      // harmless (issue bingle_ux_rn#74).
      if (AppState.currentState === 'active') {
        client.foregrounding();
      }
    } catch (error) {
      // Let a later attempt retry if the engine failed to start.
      engineStartedRef.current = false;
      throw error;
    }
  };

  // Whether to ask for the iCloud Keychain choice (bingle_ux_rn#141). A failed read asks
  // nothing now; the next launch reads again.
  const refreshKeySyncPending = async () => {
    try {
      const keyStorage = await client.keyStorageStatus();
      setKeySyncPending(keyStorage?.sync_choice_pending === true);
    } catch (error) {
      console.warn('Could not read the key storage:', error);
    }
  };

  // A key left in the Keychain by an earlier install (bingle_ux_rn#141), when there is no
  // account and the user hasn't chosen another.
  const findStoredKey = async () => {
    if (storedKeyDeclinedRef.current) {
      setStoredKey(null);
      return;
    }
    try {
      const keyStorage = await client.keyStorageStatus();
      const address = keyStorage?.stored_address ?? null;
      setStoredKey(
        keyStorage !== null && address !== null
          ? { address, synced: !keyStorage.device_only }
          : null,
      );
    } catch (error) {
      console.warn('Could not read the key storage:', error);
      setStoredKey(null);
    }
  };

  // Called by the activation screen once registration makes the keypair ACTIVE.
  // Without starting the engine here the app would show the conversation list
  // but never begin listening (no TrianglePing -> never Registered).
  const handleActivated = async () => {
    setIsActivated(true);
    setOnboardingPending(false);
    await refreshKeySyncPending();
    // Resolve the handle once, now that the account is ACTIVE (registered). This is a
    // one-time read; the native side serves it from its memo with no blockchain call.
    try {
      const status = await client.getKeypairStatus();
      if (status.handle) {
        setMyHandle(status.handle);
      }
    } catch (error) {
      console.info('Could not resolve handle after activation:', error);
    }
    try {
      await startEngine();
    } catch (error) {
      console.error('Failed to start BingleJsi after activation:', error);
    }
  };

  // The account was deleted (issue bingle_ux_rn#45): forget it and return to first run.
  // The client initialises the engine afresh on its next call, which finds no
  // keypair, so checkActivation routes to onboarding or activation.
  const handleAccountDeleted = async () => {
    engineStartedRef.current = false;
    onboardingRef.current = null;
    setMyHandle(null);
    setOnboardingPending(false);
    setKeySyncPending(false);
    setIsActivated(null);
    try {
      await progressFile().clear();
    } catch (error) {
      console.warn('Could not clear onboarding progress:', error);
    }
    // The age check's record goes with the account (#54).
    try {
      await ageRecordFile().clear();
    } catch (error) {
      console.warn('Could not clear the age check record:', error);
    }
    await checkActivation();
  };

  // Whether the state file is open (bingle_ux_rn#142). A launch while the device was locked
  // (a background launch) couldn't read its key: load it again once unlocked,
  // and until then stay on the spinner rather than treat the empty state as a
  // new user. A state file restored from a backup needs the recovery phrase.
  const stateFileOpen = async (): Promise<boolean> => {
    let fileStatus;
    try {
      fileStatus = await client.stateFileStatus();
      if (fileStatus === 'locked' && (await isProtectedDataAvailable())) {
        await client.reloadState();
        fileStatus = await client.stateFileStatus();
      }
    } catch (error) {
      console.warn('Could not check the state file:', error);
      return true;
    }
    if (fileStatus === 'locked') {
      console.log('State file locked; waiting for the unlock.');
      return false;
    }
    setRestoredState(fileStatus === 'recovery_phrase_required');
    return fileStatus !== 'recovery_phrase_required';
  };

  const checkActivation = async () => {
    console.log('Checking activation status...');
    if (!(await stateFileOpen())) {
      return;
    }
    let keypairStatus;
    try {
      keypairStatus = await client.getKeypairStatus();
    } catch (error) {
      console.error('Failed to check keypair status:', error);
      setIsActivated(false);
      return;
    }

    console.log('keypair status:', keypairStatus.status);
    if (keypairStatus.status === 'UPGRADE_REQUIRED') {
      // The app is too old to understand the current keypair. Halt here and
      // tell the user to upgrade; do not continue into the app.
      setUpgradeRequired(true);
    } else if (keypairStatus.status === 'NO_BLOCKCHAIN') {
      // A genuine first run (no cached status) routes to the blockchain-error
      // screen. An already-ACTIVE session treats a NO_BLOCKCHAIN poll as a
      // transient blip and keeps going — messages just queue until it clears.
      if (isActivatedRef.current !== true) {
        setBlockchainError(true);
      }
    } else {
      setBlockchainError(false);
      if (keypairStatus.status === 'ACTIVE') {
        if (keypairStatus.handle) {
          setMyHandle(keypairStatus.handle);
        }
        try {
          const progress = await progressFile().read();
          // Only this account's progress: onboarding discards any other (bingle_ux_rn#134).
          if (
            progress !== null &&
            progress.address === keypairStatus.address &&
            (progress.registered === true ||
              progress.registrationId !== undefined)
          ) {
            setOnboardingPending(true);
          }
        } catch (error) {
          console.warn('Could not read onboarding progress:', error);
        }
        await refreshKeySyncPending();
        setIsActivated(true);
        await startEngine();
      } else {
        if (keypairStatus.status === 'None') {
          await findStoredKey();
        }
        setIsActivated(false);
      }
    }
  };

  useEffect(() => {
    const listenSub = DeviceEventEmitter.addListener(
      'bingle:onListening',
      (event: ListeningEvent) => {
        setIsListening(event.listening);
      },
    );

    const errorSub = DeviceEventEmitter.addListener(
      'bingle:blockchainError',
      () => {
        // Only fall back to the blockchain-error screen from first-run/activation.
        // An already-ACTIVE session rides out the blip rather than blanking out.
        if (isActivatedRef.current !== true) {
          setBlockchainError(true);
        }
      },
    );

    const upgradeSub = DeviceEventEmitter.addListener(
      'bingle:upgradeRequired',
      () => {
        setUpgradeRequired(true);
      },
    );

    return () => {
      listenSub.remove();
      errorSub.remove();
      upgradeSub.remove();
    };
  }, []);

  // Tell the native engine when we background/foreground so it can refresh its
  // relay registration on resume (so inbound recovers fast — issue bingle_ux_rn#50) and pause
  // keep-alives while suspended. Only meaningful once the engine is running;
  // before that there is no registration to refresh, so we gate on
  // engineStartedRef. Reading it (and the previous AppState) at event time keeps
  // this a mount-once subscription with no stale closures.
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (!engineStartedRef.current) {
        return;
      }
      // 'inactive' is a transient state (not emitted on Android); only act on the
      // settled active/background edges. A resume comes in as active with a
      // non-active previous state; a suspend settles on 'background'.
      if (nextState === 'active' && prevState !== 'active') {
        client.foregrounding();
      } else if (nextState === 'background') {
        client.backgrounding();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadApplicationBuildConfig().then(config => {
      if (!cancelled) {
        setBuildConfig(config);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    termsAcceptanceRequired()
      .then(required => {
        if (!cancelled) {
          setTermsRequired(required);
        }
      })
      .catch(error => {
        // Fail closed: show the terms rather than let the user skip them.
        console.warn('Failed to check terms acceptance:', error);
        if (!cancelled) {
          setTermsRequired(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    checkActivation();
    // Run once on mount. checkActivation reads the latest state via refs, so it
    // does not need to be a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The spinner (isActivated === null) must never be terminal. While we haven't
  // resolved to a real screen, keep re-checking so a transient outage — or a
  // reset that lands us back on null — recovers on its own instead of hanging.
  useEffect(() => {
    if (isActivated !== null) {
      return;
    }
    const interval = setInterval(() => {
      checkActivation();
    }, BLOCKCHAIN_RETRY_INTERVAL);
    return () => clearInterval(interval);
    // Re-armed only when isActivated changes; checkActivation reads latest state
    // via refs so it is intentionally omitted from the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActivated]);

  // App-store onboarding (bingle_ux_rn#89) replaces activation in a prepaid build that has a
  // registration service. Created once: its callbacks only use state setters
  // and refs.
  if (
    onboardingRef.current === null &&
    buildConfig !== null &&
    buildConfig.fundingMode === 'prepaid' &&
    buildConfig.registrarUrl !== null
  ) {
    onboardingRef.current = createOnboarding(buildConfig, {
      onFinished: handleActivated,
      onRestored: checkActivation,
    });
  }
  const onboarding = onboardingRef.current;

  return (
    <SafeAreaProvider>
      <ErrorBoundary
        FallbackComponent={ErrorScreen}
        onReset={() => {
          setIsActivated(null);
          setBlockchainError(false);
          setUpgradeRequired(false);
          // Re-resolve to a real screen. Without this the app sits on the spinner
          // forever after a reset because nothing else re-checks activation.
          checkActivation();
        }}
      >
        <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
        {upgradeRequired ? (
          <UpgradeRequiredScreen />
        ) : termsRequired === true ? (
          <TermsScreen onAccepted={() => setTermsRequired(false)} />
        ) : blocksApp(ageCheck.status) ? (
          <AgeCheckScreen
            reason={ageCheck.status}
            onCheckAgain={ageCheck.checkAgain}
          />
        ) : restoredState ? (
          <RestoredStateScreen
            onDone={() => {
              setRestoredState(false);
              checkActivation();
            }}
          />
        ) : blockchainError ? (
          <BlockchainErrorScreen onRecovered={checkActivation} />
        ) : isActivated === null ||
          termsRequired === null ||
          fundingMode === null ||
          ageCheck.status === 'pending' ? (
          <SafeAreaView
            style={[
              styles.loadingContainer,
              isDarkMode
                ? styles.loadingContainerDark
                : styles.loadingContainerLight,
            ]}
          >
            <BingleIcon size={80} />
            <ActivityIndicator
              size="large"
              color={ACCENT_COLOR}
              style={styles.loadingSpinner}
            />
          </SafeAreaView>
        ) : storedKey !== null && !isActivated ? (
          <StoredKeyScreen
            storedKey={storedKey}
            onRestored={async () => {
              // Clear the stored key only once the account is known: cleared first, onboarding
              // shows while the status check is in flight.
              await checkActivation();
              setStoredKey(null);
            }}
            onUseAnother={() => {
              storedKeyDeclinedRef.current = true;
              setStoredKey(null);
            }}
          />
        ) : isActivated && !onboardingPending && keySyncPending ? (
          <KeySyncScreen onDone={() => setKeySyncPending(false)} />
        ) : (!isActivated || onboardingPending) && onboarding !== null ? (
          <OnboardingScreen controller={onboarding} />
        ) : !isActivated ? (
          <NavigationContainer>
            <ActivationScreen
              onActivated={handleActivated}
              onBlockchainError={() => setBlockchainError(true)}
              fundingMode={fundingMode}
            />
          </NavigationContainer>
        ) : (
          <AccountContext.Provider
            value={{
              myHandle,
              isActive: isActivated === true,
              onAccountDeleted: handleAccountDeleted,
            }}
          >
            <NudgeContext.Provider value={nudge}>
              <NavigationContainer>
                <Stack.Navigator
                  screenOptions={{
                    headerShown: false,
                  }}
                >
                  <Stack.Screen
                    name="ConversationList"
                    component={ConversationListScreen}
                  />
                  <Stack.Screen name="Chat" component={ChatScreen} />
                  <Stack.Screen
                    name="NewMessage"
                    component={NewMessageScreen}
                  />
                  <Stack.Screen
                    name="About"
                    component={AboutScreen}
                    options={{ presentation: 'modal' }}
                  />
                  <Stack.Screen
                    name="Settings"
                    component={SettingsScreen}
                    options={{ presentation: 'modal' }}
                  />
                  <Stack.Screen
                    name="Report"
                    component={ReportScreen}
                    options={{ presentation: 'modal' }}
                  />
                  <Stack.Screen
                    name="Terms"
                    component={TermsScreen}
                    options={{ presentation: 'modal' }}
                  />
                  <Stack.Screen
                    name="DeleteAccount"
                    component={DeleteAccountScreen}
                    options={{ presentation: 'modal', gestureEnabled: false }}
                  />
                </Stack.Navigator>
              </NavigationContainer>
            </NudgeContext.Provider>
          </AccountContext.Provider>
        )}
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

export default App;
