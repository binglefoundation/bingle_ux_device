import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon } from '../components/Icons';
import { saveTermsAcceptance } from '../api/terms';
import { TERMS_SECTIONS, TERMS_TITLE, TERMS_VERSION } from '../legal/terms';
import styles from './TermsScreen.scss';
import { APP_NAME } from '../branding';

interface TermsScreenProps {
  /** Present on the first-run gate: the screen shows Agree and no way out. */
  onAccepted?: () => void;
  /** Present when opened from About as a read-only page. */
  navigation?: { goBack: () => void };
}

/**
 * The flavour's Terms of Use (issues bingle_ux_rn#35, bingle_ux_rn#110, bingle_ux_rn#224). As the first-run gate it requires the
 * user to agree before the app can be used; from About it is read-only.
 */
const TermsScreen = ({ onAccepted, navigation }: TermsScreenProps) => {
  const insets = useSafeAreaInsets();
  const isGate = onAccepted !== undefined;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onAgree = async () => {
    if (!onAccepted || saving) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveTermsAcceptance();
      onAccepted();
    } catch (e) {
      console.warn('Failed to save terms acceptance:', e);
      setError('Could not save your acceptance. Please try again.');
      setSaving(false);
    }
  };

  // Computed outside JSX: the padding depends on the safe-area inset, so it
  // cannot live in the .scss module.
  const bodyPadding = { paddingBottom: isGate ? 24 : insets.bottom + 24 };
  const footerPadding = { paddingBottom: insets.bottom + 12 };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        {isGate ? (
          <View style={styles.headerSpacer} />
        ) : (
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation?.goBack()}
            testID="terms-close-button"
          >
            <BackIcon size={24} />
            <Text style={styles.backText}>Close</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>Terms of Use</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={[styles.bodyContent, bodyPadding]}
        testID="terms-body"
      >
        {isGate ? (
          <Text style={styles.intro}>
            Before you use {APP_NAME}, please read and agree to the{' '}
            {TERMS_TITLE}.
          </Text>
        ) : null}
        {TERMS_SECTIONS.map((section, index) => (
          <View key={section.heading ?? `section-${index}`}>
            {section.heading ? (
              <Text style={styles.heading}>{section.heading}</Text>
            ) : null}
            {section.paragraphs?.map(p => (
              <Text key={p} style={styles.paragraph}>
                {p}
              </Text>
            ))}
            {section.bullets?.map(b => (
              <Text key={b} style={styles.bullet}>
                {`• ${b}`}
              </Text>
            ))}
            {section.closing?.map(p => (
              <Text key={p} style={styles.paragraph}>
                {p}
              </Text>
            ))}
          </View>
        ))}
        <Text style={styles.version}>{`Version ${TERMS_VERSION}`}</Text>
      </ScrollView>

      {isGate ? (
        <View style={[styles.footer, footerPadding]}>
          {error ? (
            <Text style={styles.error} testID="terms-error">
              {error}
            </Text>
          ) : null}
          <Text style={styles.footerNote}>
            There is no tolerance for objectionable content or abusive users.
          </Text>
          <TouchableOpacity
            style={[styles.button, saving && styles.buttonDisabled]}
            disabled={saving}
            onPress={onAgree}
            testID="terms-agree-button"
          >
            <Text style={styles.buttonText}>Agree</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

export default TermsScreen;
