import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon, BingleIcon } from '../components/Icons';
import { client, VersionInfo } from '../api/client';
import { loadApplicationBuildConfig } from '../api/applicationBuildConfig';
import { loadTermsAcceptance, TermsAcceptance } from '../api/terms';
import { PRIVACY_URL, TERMS_URL, TERMS_VERSION } from '../legal/terms';
import {
  APP_VERSION,
  LICENSE_LINE,
  REPO_URL_APP,
  REPO_URL_CORE,
  formatNetworkVersion,
} from '../constants';
import styles from './AboutScreen.scss';
import { APP_NAME } from '../branding';

/** The core module listed first; the rest follow sorted by name. */
const BASE_MODULE = 'Base';

type ModuleVersion = { module: string; info: VersionInfo };

/** Every native module's version in a stable order, or null when unavailable.
 * Falls back to the single core version() when getVersions() fails (bingle_ux_rn#166). */
const loadModuleVersions = async (): Promise<ModuleVersion[] | null> => {
  try {
    const versions = await client.getVersions();
    return Object.keys(versions)
      .sort((a, b) =>
        a === BASE_MODULE ? -1 : b === BASE_MODULE ? 1 : a.localeCompare(b),
      )
      .map(module => ({ module, info: versions[module] }));
  } catch {
    const info = await client.getVersion().catch(() => null);
    return info ? [{ module: BASE_MODULE, info }] : null;
  }
};

const AboutScreen = ({ navigation }: any) => {
  const privacyUrl = PRIVACY_URL;
  const insets = useSafeAreaInsets();
  const [network, setNetwork] = useState<string | null>(null);
  const [versions, setVersions] = useState<ModuleVersion[] | null>(null);
  const [guidelinesUrl, setGuidelinesUrl] = useState<string | null>(null);
  const [buildNumber, setBuildNumber] = useState<number | null>(null);
  const [acceptance, setAcceptance] = useState<TermsAcceptance | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // The About screen is informational; failed core version calls should
      // degrade to "unavailable" rather than tear down the screen.
      const [networkData, versionData, buildConfig, accepted] =
        await Promise.all([
          client.getNetwork().catch(() => null),
          loadModuleVersions(),
          loadApplicationBuildConfig(),
          loadTermsAcceptance(),
        ]);
      if (!cancelled) {
        setNetwork(networkData);
        setVersions(versionData);
        setGuidelinesUrl(buildConfig.communityGuidelinesUrl);
        setBuildNumber(buildConfig.buildNumber);
        setAcceptance(accepted);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const openLink = (url: string) => {
    Linking.openURL(url).catch(() => {});
  };

  const renderRow = (label: string, value: string) => (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} selectable>
        {value}
      </Text>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          testID="about-back-button"
        >
          <BackIcon size={24} />
          <Text style={styles.backText}>Close</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={[
          styles.bodyContent,
          { paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.brand}>
          <BingleIcon size={56} />
          <Text style={styles.brandName}>{APP_NAME}</Text>
          <Text style={styles.brandVersion} testID="about-app-version">
            {formatNetworkVersion(network, buildNumber)}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App</Text>
          {renderRow('Version', APP_VERSION)}
          {renderRow(
            'Build',
            buildNumber === null ? 'Unknown' : String(buildNumber),
          )}
          {renderRow('Network', network ?? 'Unknown')}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Core (bingle_rust)</Text>
          {versions ? (
            versions.map(({ module, info }) => (
              <View key={module} testID={`about-module-${module}`}>
                <Text style={styles.moduleTitle}>{module}</Text>
                {renderRow('Version', info.version)}
                {renderRow('Git SHA', info.gitSha ?? '—')}
                {renderRow('Build', info.buildNumber)}
                {renderRow('Built', info.buildTimestamp)}
              </View>
            ))
          ) : (
            <Text style={styles.unavailable} testID="about-core-unavailable">
              Version information unavailable.
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Legal</Text>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => navigation.navigate('Terms')}
            testID="about-terms"
          >
            <Text style={styles.linkText}>Terms of Use</Text>
            <Text style={styles.linkUrl} testID="about-terms-status">
              {acceptance
                ? `Version ${acceptance.version} · accepted ${new Date(
                    acceptance.acceptedAt,
                  ).toLocaleDateString()}`
                : `Version ${TERMS_VERSION}`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => openLink(TERMS_URL)}
            testID="about-terms-online"
          >
            <Text style={styles.linkText}>Terms of Use online</Text>
            <Text style={styles.linkUrl}>{TERMS_URL}</Text>
          </TouchableOpacity>
          {privacyUrl ? (
            <TouchableOpacity
              style={styles.linkRow}
              onPress={() => openLink(privacyUrl)}
              testID="about-privacy"
            >
              <Text style={styles.linkText}>Privacy policy</Text>
              <Text style={styles.linkUrl}>{privacyUrl}</Text>
            </TouchableOpacity>
          ) : null}
          {guidelinesUrl ? (
            <TouchableOpacity
              style={styles.linkRow}
              onPress={() => openLink(guidelinesUrl)}
              testID="about-community-guidelines"
            >
              <Text style={styles.linkText}>Community Guidelines</Text>
              <Text style={styles.linkUrl}>{guidelinesUrl}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Source</Text>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => openLink(REPO_URL_APP)}
            testID="about-link-app"
          >
            <Text style={styles.linkText}>App on GitHub</Text>
            <Text style={styles.linkUrl}>{REPO_URL_APP}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.linkRow}
            onPress={() => openLink(REPO_URL_CORE)}
            testID="about-link-core"
          >
            <Text style={styles.linkText}>Core on GitHub</Text>
            <Text style={styles.linkUrl}>{REPO_URL_CORE}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.license}>{LICENSE_LINE}</Text>
      </ScrollView>
    </View>
  );
};

export default AboutScreen;
