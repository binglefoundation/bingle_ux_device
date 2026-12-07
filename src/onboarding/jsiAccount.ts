// The onboarding account keys over the native core (binglefoundation/bingle_rust#344, in
// react-native-bingle-jsi 0.3.27): an account created offline, and co-signing of the groups the
// registration service builds.
import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../api/client';
import { withSyncedKeyConsent } from '../api/syncedKeyGuard';
import type { OnboardingAccount } from './ports';
import type { UnsignedGroup } from './registrar';

export class JsiOnboardingAccount implements OnboardingAccount {
  available(): boolean {
    return true;
  }

  async currentAddress(): Promise<string | null> {
    const status = await client.getKeypairStatus();
    if (status.status === 'None') {
      return null;
    }
    // Never report "no account" when the status is unknown: a new account would replace it.
    if (status.address === undefined) {
      throw new Error(`The account status is unavailable (${status.status})`);
    }
    return status.address;
  }

  // A generated keypair needs no funding or chain access (bingle_rust #344). Replacing a
  // key synced through iCloud Keychain asks first (bingle_ux_rn#179).
  async createAccount(): Promise<string> {
    await withSyncedKeyConsent(replace => client.generateKeypair(replace));
    const address = await this.currentAddress();
    if (address === null) {
      throw new Error('The new account was not saved');
    }
    return address;
  }

  signRegistration(group: UnsignedGroup, handle: string): Promise<string[]> {
    return BingleJsi.signRegistrationGroup(
      [...group.transactions],
      [...group.sign_indexes],
      handle,
    );
  }

  async beginRecovery(): Promise<string> {
    return (await BingleJsi.beginRecoveryKeypair()).id;
  }

  signRecovery(group: UnsignedGroup, handle: string): Promise<string[]> {
    return BingleJsi.signRecoveryGroup(
      [...group.transactions],
      [...group.sign_indexes],
      handle,
    );
  }

  async completeRecovery(): Promise<void> {
    await BingleJsi.completeRecoveryKeypair();
  }

  async recoveryPhrase(): Promise<string> {
    return (await client.getExportedKey()).passphrase;
  }
}
