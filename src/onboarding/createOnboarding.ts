// Builds the onboarding flow (bingle_ux_rn#89) over the real service, native core and store.
import { Platform } from 'react-native';
import type { ApplicationBuildConfig } from '../api/applicationBuildConfig';
import { client } from '../api/client';
import { withSyncedKeyConsent } from '../api/syncedKeyGuard';
import { createIosRegistration } from '../registration/ios/iosRegistration';
import { IosPlatform } from './iosPlatform';
import { JsiOnboardingAccount } from './jsiAccount';
import { OnboardingController } from './OnboardingController';
import { progressFile } from './progressFile';
import { Registrar } from './registrar';

export interface OnboardingCallbacks {
  readonly onFinished: () => void;
  readonly onRestored: () => void;
}

// Whether this build reaches users through the App Store (or TestFlight) rather than a
// development install: App Store signing, which also picks production APNs.
export const isStoreInstall = (config: ApplicationBuildConfig): boolean =>
  config.env === 'production';

export const createOnboarding = (
  config: ApplicationBuildConfig,
  callbacks: OnboardingCallbacks,
): OnboardingController =>
  new OnboardingController({
    registrar:
      config.registrarUrl === null
        ? null
        : new Registrar(config.registrarUrl, fetch),
    account: new JsiOnboardingAccount(),
    // Android's Play Integrity, Play Billing and Install Referrer support is bingle_ux_rn#93.
    platform:
      Platform.OS === 'ios' ? new IosPlatform(createIosRegistration()) : null,
    progress: progressFile(),
    restore: {
      registered: async phrase =>
        (await client.inspectPassphrase(phrase)).status === 'ACTIVE',
      // Replacing a key synced through iCloud Keychain asks first (bingle_ux_rn#179).
      restore: phrase =>
        withSyncedKeyConsent(replace => client.importKeypair(phrase, replace)),
    },
    keySync: {
      available: async () => (await client.keyStorageStatus()) !== null,
      choose: sync => client.setKeySync(sync),
      markBackedUp: () => client.markPhraseBackedUp(),
    },
    storeInstall: isStoreInstall(config),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    random: Math.random,
    onFinished: callbacks.onFinished,
    onRestored: callbacks.onRestored,
  });
