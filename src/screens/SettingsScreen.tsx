import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon } from '../components/Icons';
import { client, Contact, KeyStorageStatus } from '../api/client';
import { isLocalBlockEnabled } from '../api/blocking';
import { includeInBackups, setIncludeInBackups } from '../api/deviceStorage';
import { getEffectiveIpFamily, IpFamily, saveIpFamily } from '../api/ipFamily';
import {
  getEffectiveMessaging,
  loadUserPrefs,
  saveUserPrefs,
  sfModeToGates,
  SfMode,
} from '../api/messagingSettings';
import styles from './SettingsScreen.scss';
import { ACCENT_COLOR } from '../theme';

// The four store-and-forward choices, in display order, with the privacy copy
// that explains what each direction posts to / reads from an on-chain Mailbox.
const SF_OPTIONS: { mode: SfMode; label: string; description: string }[] = [
  {
    mode: 'both',
    label: 'Both',
    description:
      'Store my outbound messages for offline recipients, and fetch messages left for me when I reconnect.',
  },
  {
    mode: 'send',
    label: 'Send',
    description:
      'When a recipient is offline, post my encrypted message to their Mailbox until they reconnect.',
  },
  {
    mode: 'receive',
    label: 'Receive',
    description:
      'Poll my own Mailbox when I reconnect, reading messages others left for me while I was offline.',
  },
  {
    mode: 'none',
    label: 'None',
    description: 'Never use the Mailbox. Messages are only delivered live.',
  },
];

// The IP family choices (issue bingle_ux_rn#208), shown only in builds whose
// ip_family_control is `show` (developer and test builds).
const IP_FAMILY_OPTIONS: { value: IpFamily; label: string }[] = [
  { value: 'auto', label: 'IPv4 + IPv6 (automatic)' },
  { value: 'v4', label: 'IPv4 only' },
  { value: 'v6', label: 'IPv6 only' },
];

const SettingsScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [network, setNetwork] = useState<string | null>(null);

  const [notifyOn, setNotifyOn] = useState(false);
  const [notifyEditable, setNotifyEditable] = useState(true);
  const [notifyGatewayUrl, setNotifyGatewayUrl] = useState<string | null>(null);

  const [sfMode, setSfMode] = useState<SfMode>('none');
  const [sfEditable, setSfEditable] = useState(true);
  const [sfVisible, setSfVisible] = useState(true);

  const [contentFilterOn, setContentFilterOn] = useState(true);
  const [contentFilterEditable, setContentFilterEditable] = useState(false);

  // The moderator blocklist (issue bingle_ux_rn#213); shown only when the build lets the
  // user change it.
  const [globalBlockOn, setGlobalBlockOn] = useState(true);
  const [globalBlockEditable, setGlobalBlockEditable] = useState(false);

  // Self-service block list (issue bingle_ux_rn#34); null when the build disables it.
  const [blocked, setBlocked] = useState<Contact[] | null>(null);

  // Where the account key is kept (issue bingle_ux_rn#141); null where the phrase stays in
  // the state file (Android).
  const [keyStorage, setKeyStorage] = useState<KeyStorageStatus | null>(null);

  // Whether the app's data goes into device backups (issue bingle_ux_rn#143); null where
  // there is no such choice (Android).
  const [backups, setBackups] = useState<boolean | null>(null);

  // The IP family the next start uses (issue bingle_ux_rn#208); the section shows only
  // when the build shows the control.
  const [ipFamily, setIpFamily] = useState<IpFamily>('auto');
  const [ipFamilyVisible, setIpFamilyVisible] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // The network selects the per-identity prefs file; a failed read degrades
      // to the policy defaults rather than tearing down the screen.
      const net = await client.getNetwork().catch(() => null);
      const effective = await getEffectiveMessaging(net);
      if (cancelled) {
        return;
      }
      setNetwork(net);
      setNotifyOn(effective.notify.value);
      setNotifyEditable(effective.notify.editable);
      setNotifyGatewayUrl(effective.notifyGatewayUrl);
      setSfMode(effective.storeAndForward.mode);
      setSfEditable(effective.storeAndForward.editable);
      setSfVisible(effective.storeAndForward.visible);
      setContentFilterOn(effective.contentFilter.value);
      setContentFilterEditable(effective.contentFilter.editable);
      setGlobalBlockOn(effective.globalBlock.value);
      setGlobalBlockEditable(effective.globalBlock.editable);
      if (effective.globalBlock.editable) {
        // Prefer the engine's live state when it has a blocklist; a failed read
        // keeps the saved choice.
        const live = await client.getMessagingSettings().catch(() => null);
        if (cancelled) {
          return;
        }
        if (typeof live?.global_block === 'boolean') {
          setGlobalBlockOn(live.global_block);
        }
      }
      // A failed read of the block list hides the section rather than the screen.
      const blockList = (await isLocalBlockEnabled().catch(() => false))
        ? await client.getBlockedContacts().catch(() => null)
        : null;
      if (cancelled) {
        return;
      }
      setBlocked(blockList);
      // A failed read hides the section rather than the screen.
      const keys = await client.keyStorageStatus().catch(() => null);
      if (cancelled) {
        return;
      }
      setKeyStorage(keys);
      const backupChoice = await includeInBackups().catch(() => null);
      if (cancelled) {
        return;
      }
      setBackups(backupChoice);
      // A failed read hides the section rather than the screen.
      const family = await getEffectiveIpFamily(net).catch(() => null);
      if (cancelled) {
        return;
      }
      setIpFamily(family?.value ?? 'auto');
      setIpFamilyVisible(family?.visible ?? false);
      setLoading(false);
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist the user's choice for this identity and push it to the running
  // engine via the runtime API (bingle_jsi #242) so it takes effect without a
  // restart. On failure we restore the previously saved choice, so it is not
  // applied from the init config on the next start, and revert the optimistic UI
  // change.
  const persistAndApply = async (
    nextNotify: boolean,
    nextSf: SfMode,
    revert: () => void,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const previous = await loadUserPrefs(network);
      // A hidden store-and-forward control shows the policy value, not a user
      // choice, so keep whatever the user last saved rather than overwrite it.
      const storeAndForward = sfVisible ? nextSf : previous.storeAndForward;
      await saveUserPrefs(network, {
        ...previous,
        notify: nextNotify,
        storeAndForward,
      });
      try {
        const gates = sfModeToGates(nextSf);
        await client.setStoreAndForward(gates.send, gates.receive);
        await client.setNotify(nextNotify, notifyGatewayUrl);
      } catch (applyError) {
        await saveUserPrefs(network, previous);
        throw applyError;
      }
    } catch (e) {
      console.warn('Failed to apply messaging settings:', e);
      revert();
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const onToggleNotify = (next: boolean) => {
    if (!notifyEditable || busy) {
      return;
    }
    const prev = notifyOn;
    setNotifyOn(next);
    persistAndApply(next, sfMode, () => setNotifyOn(prev));
  };

  const onSelectSf = (mode: SfMode) => {
    if (!sfEditable || busy || mode === sfMode) {
      return;
    }
    const prev = sfMode;
    setSfMode(mode);
    persistAndApply(notifyOn, mode, () => setSfMode(prev));
  };

  // The content filter is enforced in the send path (ChatScreen), which reads
  // the saved choice on every send, so persisting it is all that's needed.
  const onToggleContentFilter = async (next: boolean) => {
    if (!contentFilterEditable || busy) {
      return;
    }
    const prev = contentFilterOn;
    setContentFilterOn(next);
    setBusy(true);
    setError(null);
    try {
      const previous = await loadUserPrefs(network);
      await saveUserPrefs(network, { ...previous, contentFilter: next });
    } catch (e) {
      console.warn('Failed to save content filter setting:', e);
      setContentFilterOn(prev);
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // The engine binds its socket once, at start, so the choice is saved for the
  // next start rather than applied to the running engine.
  const onSelectIpFamily = async (value: IpFamily) => {
    if (!ipFamilyVisible || busy || value === ipFamily) {
      return;
    }
    const prev = ipFamily;
    setIpFamily(value);
    setBusy(true);
    setError(null);
    try {
      await saveIpFamily(network, value);
    } catch (e) {
      console.warn('Failed to save the IP family setting:', e);
      setIpFamily(prev);
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Switch the running engine's blocklist and save the choice, so start-up
  // applies it again (bingle_ux_rn#213). If the engine refuses, restore the previously
  // saved choice and revert the switch.
  const onToggleGlobalBlock = async (next: boolean) => {
    if (!globalBlockEditable || busy) {
      return;
    }
    const prev = globalBlockOn;
    setGlobalBlockOn(next);
    setBusy(true);
    setError(null);
    try {
      const previous = await loadUserPrefs(network);
      await saveUserPrefs(network, { ...previous, globalBlock: next });
      try {
        await client.setGlobalBlock(next);
      } catch (applyError) {
        await saveUserPrefs(network, previous);
        throw applyError;
      }
    } catch (e) {
      console.warn('Failed to apply moderator blocklist setting:', e);
      setGlobalBlockOn(prev);
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const applyKeySync = async (sync: boolean, current: KeyStorageStatus) => {
    setBusy(true);
    setError(null);
    try {
      if (!sync && !current.phrase_backed_up) {
        await client.markPhraseBackedUp();
      }
      await client.setKeySync(sync);
      setKeyStorage({
        ...current,
        device_only: !sync,
        sync_choice_pending: false,
        phrase_backed_up: current.phrase_backed_up || !sync,
      });
    } catch (e) {
      console.warn('Failed to change where the account key is kept:', e);
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const onToggleBackups = async (include: boolean) => {
    if (backups === null || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setIncludeInBackups(include);
      setBackups(include);
    } catch (e) {
      console.warn('Failed to change the device backup setting:', e);
      setError('Could not apply that change. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Turning sync off deletes the synced copy, which removes it from the user's
  // other devices, so it needs the recovery phrase saved first (bingle_ux_rn#141).
  const onToggleKeySync = (sync: boolean) => {
    const current = keyStorage;
    if (current === null || busy) {
      return;
    }
    if (sync) {
      applyKeySync(true, current);
      return;
    }
    Alert.alert(
      'Keep your account key on this iPhone only?',
      "The copy in iCloud Keychain is deleted, which removes it from your other devices once they sync; a device that doesn't sync again keeps its copy. Without iCloud Keychain, your recovery phrase is the only way to restore your account if you lose this iPhone, so make sure you've saved it (Export Key in the menu).",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: "I've saved my phrase",
          style: 'destructive',
          onPress: () => applyKeySync(false, current),
        },
      ],
    );
  };

  const onUnblock = (contact: Contact) => {
    Alert.alert(
      `Unblock ${contact.handle}?`,
      'You will receive their messages again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unblock',
          onPress: async () => {
            setBusy(true);
            setError(null);
            try {
              await client.unblockUser(contact.id);
              setBlocked(prev => (prev ?? []).filter(c => c.id !== contact.id));
            } catch (e) {
              console.warn('Failed to unblock user:', e);
              setError('Could not unblock that user. Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          testID="settings-back-button"
        >
          <BackIcon size={24} />
          <Text style={styles.backText}>Close</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={ACCENT_COLOR} />
        </View>
      ) : (
        <ScrollView
          style={styles.body}
          contentContainerStyle={[
            styles.bodyContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
        >
          {error ? (
            <Text style={styles.error} testID="settings-error">
              {error}
            </Text>
          ) : null}

          {/* With no gateway there is nothing to ask (bingle_ux_rn#223). */}
          {notifyGatewayUrl !== null ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Notify</Text>
              <View style={styles.toggleRow}>
                <View style={styles.toggleLabelColumn}>
                  <Text style={styles.rowLabel}>Push nudge on give-up</Text>
                  <Text style={styles.rowDescription}>
                    When a message can't be delivered directly, ask a push
                    gateway to wake the recipient's device. The gateway learns
                    which accounts are involved and your IP address — never the
                    message content.
                  </Text>
                  {!notifyEditable ? (
                    <Text style={styles.lockedNote}>Set by this build.</Text>
                  ) : null}
                </View>
                <Switch
                  value={notifyOn}
                  onValueChange={onToggleNotify}
                  disabled={!notifyEditable || busy}
                  trackColor={{ true: ACCENT_COLOR }}
                  testID="settings-notify-switch"
                />
              </View>
            </View>
          ) : null}

          {keyStorage ? (
            <View style={styles.section} testID="settings-key-storage">
              <Text style={styles.sectionTitle}>Account key</Text>
              <View style={styles.toggleRow}>
                <View style={styles.toggleLabelColumn}>
                  <Text style={styles.rowLabel}>
                    Back up with iCloud Keychain
                  </Text>
                  <Text style={styles.rowDescription}>
                    Your account key is kept in the iPhone's Keychain, never in
                    device backups. With this on, iCloud Keychain keeps an
                    end-to-end encrypted copy, so your other Apple devices and a
                    new iPhone signed in to your Apple Account can use it.
                  </Text>
                </View>
                <Switch
                  value={!keyStorage.device_only}
                  onValueChange={onToggleKeySync}
                  disabled={busy}
                  trackColor={{ true: ACCENT_COLOR }}
                  testID="settings-key-sync-switch"
                />
              </View>
            </View>
          ) : null}

          {backups !== null ? (
            <View style={styles.section} testID="settings-backups">
              <Text style={styles.sectionTitle}>Device backups</Text>
              <View style={styles.toggleRow}>
                <View style={styles.toggleLabelColumn}>
                  <Text style={styles.rowLabel}>Include in device backups</Text>
                  <Text style={styles.rowDescription}>
                    With this on, your conversations, contacts and settings go
                    into this iPhone's backups, such as iCloud Backup, still
                    encrypted: a restored backup opens them after you enter your
                    recovery phrase. With it off, they stay on this iPhone only,
                    and a new or restored iPhone starts without them. Backups
                    already made keep what they have.
                  </Text>
                </View>
                <Switch
                  value={backups}
                  onValueChange={onToggleBackups}
                  disabled={busy}
                  trackColor={{ true: ACCENT_COLOR }}
                  testID="settings-backups-switch"
                />
              </View>
            </View>
          ) : null}

          {blocked ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Blocked users</Text>
              {blocked.length === 0 ? (
                <Text
                  style={styles.sectionIntro}
                  testID="settings-blocked-empty"
                >
                  You haven't blocked anyone. To block someone, use the menu in
                  your conversation with them.
                </Text>
              ) : (
                blocked.map(contact => (
                  <View
                    key={contact.id}
                    style={styles.toggleRow}
                    testID={`settings-blocked-${contact.id}`}
                  >
                    <Text style={styles.rowLabel}>{contact.handle}</Text>
                    <TouchableOpacity
                      onPress={() => onUnblock(contact)}
                      disabled={busy}
                      testID={`settings-unblock-${contact.id}`}
                    >
                      <Text style={styles.unblockText}>Unblock</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          ) : null}

          {contentFilterEditable ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Content filter</Text>
              <View style={styles.toggleRow}>
                <View style={styles.toggleLabelColumn}>
                  <Text style={styles.rowLabel}>Block offensive language</Text>
                  <Text style={styles.rowDescription}>
                    Check messages on this device before they're sent, and stop
                    any that contain offensive language. Nothing leaves your
                    device for this check.
                  </Text>
                </View>
                <Switch
                  value={contentFilterOn}
                  onValueChange={onToggleContentFilter}
                  disabled={busy}
                  trackColor={{ true: ACCENT_COLOR }}
                  testID="settings-content-filter-switch"
                />
              </View>
            </View>
          ) : null}

          {globalBlockEditable ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Moderator blocklist</Text>
              <View style={styles.toggleRow}>
                <View style={styles.toggleLabelColumn}>
                  <Text style={styles.rowLabel}>
                    Hide messages from users a moderator has blocked
                  </Text>
                  <Text style={styles.rowDescription}>
                    A moderator can block a user for everyone. Turn this off to
                    see messages from blocked users anyway.
                  </Text>
                </View>
                <Switch
                  value={globalBlockOn}
                  onValueChange={onToggleGlobalBlock}
                  disabled={busy}
                  trackColor={{ true: ACCENT_COLOR }}
                  testID="settings-global-block-switch"
                />
              </View>
            </View>
          ) : null}

          {sfVisible ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Store-and-forward</Text>
              <Text style={styles.sectionIntro}>
                When a recipient is offline, an encrypted copy of the message
                can be posted to an on-chain Sidewinder Mailbox until they
                reconnect. This is more metadata-exposing than live delivery, so
                it's off by default.
              </Text>
              {SF_OPTIONS.map(option => {
                const selected = option.mode === sfMode;
                const disabled = !sfEditable || busy;
                return (
                  <TouchableOpacity
                    key={option.mode}
                    style={[
                      styles.optionRow,
                      disabled && styles.optionDisabled,
                    ]}
                    activeOpacity={disabled ? 1 : 0.7}
                    onPress={() => onSelectSf(option.mode)}
                    testID={`settings-sf-option-${option.mode}`}
                  >
                    <View style={styles.optionRadio}>
                      {selected ? <View style={styles.optionRadioDot} /> : null}
                    </View>
                    <View style={styles.optionLabelColumn}>
                      <Text style={styles.rowLabel}>{option.label}</Text>
                      <Text style={styles.rowDescription}>
                        {option.description}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
              {!sfEditable ? (
                <Text style={styles.lockedNote}>Set by this build.</Text>
              ) : null}
            </View>
          ) : null}

          {ipFamilyVisible ? (
            <View style={styles.section} testID="settings-network">
              <Text style={styles.sectionTitle}>Network</Text>
              <Text style={styles.sectionIntro}>
                Which internet protocol versions the app uses for messages, for
                testing single-stack networks. Applies the next time the app
                starts.
              </Text>
              {IP_FAMILY_OPTIONS.map(option => {
                const selected = option.value === ipFamily;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.optionRow, busy && styles.optionDisabled]}
                    activeOpacity={busy ? 1 : 0.7}
                    onPress={() => onSelectIpFamily(option.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: busy }}
                    testID={`settings-ip-family-option-${option.value}`}
                  >
                    <View style={styles.optionRadio}>
                      {selected ? <View style={styles.optionRadioDot} /> : null}
                    </View>
                    <View style={styles.optionLabelColumn}>
                      <Text style={styles.rowLabel}>{option.label}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
};

export default SettingsScreen;
