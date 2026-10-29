// The onboarding account keys over the native core (binglefoundation/bingle_rust#344): an
// unfunded keypair created offline, and co-signing of the groups the registration service
// builds. Until a react-native-bingle-jsi release has those methods, `available()` is false and
// onboarding offers only restoring an account.
import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../api/client';
import type { OnboardingAccount } from './ports';
import type { UnsignedGroup } from './registrar';

// The #344 methods, by the names the bridge is expected to give them.
interface CosignJsi {
  createUnfundedKeypair(): Promise<{ id: string }>;
  signRegistrationGroup(
    transactions: string[],
    signIndexes: number[],
  ): Promise<string[]>;
  createRecoveryKeypair(): Promise<{ id: string }>;
  signRecoveryGroup(
    transactions: string[],
    signIndexes: number[],
  ): Promise<string[]>;
  adoptRecoveryKeypair(): Promise<void>;
}

const COSIGN_METHODS: readonly (keyof CosignJsi)[] = [
  'createUnfundedKeypair',
  'signRegistrationGroup',
  'createRecoveryKeypair',
  'signRecoveryGroup',
  'adoptRecoveryKeypair',
];

const cosignJsi = (): CosignJsi | null => {
  const native = BingleJsi as unknown as Partial<
    Record<keyof CosignJsi, unknown>
  >;
  return COSIGN_METHODS.every(name => typeof native[name] === 'function')
    ? (BingleJsi as unknown as CosignJsi)
    : null;
};

export class JsiOnboardingAccount implements OnboardingAccount {
  available(): boolean {
    return cosignJsi() !== null;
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

  async createAccount(): Promise<string> {
    return (await this.#jsi().createUnfundedKeypair()).id;
  }

  signRegistration(group: UnsignedGroup): Promise<string[]> {
    return this.#jsi().signRegistrationGroup(
      [...group.transactions],
      [...group.sign_indexes],
    );
  }

  async createRecoveryAccount(): Promise<string> {
    return (await this.#jsi().createRecoveryKeypair()).id;
  }

  signRecovery(group: UnsignedGroup): Promise<string[]> {
    return this.#jsi().signRecoveryGroup(
      [...group.transactions],
      [...group.sign_indexes],
    );
  }

  completeRecovery(): Promise<void> {
    return this.#jsi().adoptRecoveryKeypair();
  }

  async recoveryPhrase(): Promise<string> {
    return (await client.getExportedKey()).passphrase;
  }

  #jsi(): CosignJsi {
    const jsi = cosignJsi();
    if (jsi === null) {
      throw new Error('This build cannot create accounts');
    }
    return jsi;
  }
}
