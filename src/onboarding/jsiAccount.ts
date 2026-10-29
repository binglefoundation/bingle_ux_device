// The onboarding account keys over the native core (binglefoundation/bingle_rust#344): an
// account created offline, and co-signing of the groups the registration service builds. The
// co-signing methods are in react-native-bingle-jsi 0.3.27; with an earlier release
// `available()` is false and onboarding offers only restoring an account.
import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../api/client';
import type { OnboardingAccount } from './ports';
import type { UnsignedGroup } from './registrar';

// The #344 methods (react-native-bingle-jsi 0.3.27).
interface CosignJsi {
  signRegistrationGroup(
    transactions: string[],
    signIndexes: number[],
    handle: string,
  ): Promise<string[]>;
  beginRecoveryKeypair(): Promise<{ id: string }>;
  signRecoveryGroup(
    transactions: string[],
    signIndexes: number[],
    handle: string,
  ): Promise<string[]>;
  completeRecoveryKeypair(): Promise<{ id: string }>;
}

const COSIGN_METHODS: readonly (keyof CosignJsi)[] = [
  'signRegistrationGroup',
  'beginRecoveryKeypair',
  'signRecoveryGroup',
  'completeRecoveryKeypair',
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

  // A generated keypair needs no funding or chain access (#344).
  async createAccount(): Promise<string> {
    this.#jsi();
    await client.generateKeypair();
    const address = await this.currentAddress();
    if (address === null) {
      throw new Error('The new account was not saved');
    }
    return address;
  }

  signRegistration(group: UnsignedGroup, handle: string): Promise<string[]> {
    return this.#jsi().signRegistrationGroup(
      [...group.transactions],
      [...group.sign_indexes],
      handle,
    );
  }

  async beginRecovery(): Promise<string> {
    return (await this.#jsi().beginRecoveryKeypair()).id;
  }

  signRecovery(group: UnsignedGroup, handle: string): Promise<string[]> {
    return this.#jsi().signRecoveryGroup(
      [...group.transactions],
      [...group.sign_indexes],
      handle,
    );
  }

  async completeRecovery(): Promise<void> {
    await this.#jsi().completeRecoveryKeypair();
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
