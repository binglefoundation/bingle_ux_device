// App Attest for registration (issue bingle_ux_rn#90), through @pagopa/io-react-native-integrity. One key per
// install is generated and attested once; each registration request then carries a fresh assertion
// over its client data (see evidence.ts). App Attest needs a real device: the Simulator reports it
// unsupported.
import {
  generateHardwareKey,
  generateHardwareSignatureWithAssertion,
  getAttestation,
  isAttestationServiceAvailable,
} from '@pagopa/io-react-native-integrity';
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { deviceFilePath } from '../../api/deviceStorage';
import { type AppAttestEvidence, attestationChallenge } from './evidence';

// The native calls used, so tests can substitute them.
export interface AppAttestNative {
  isAttestationServiceAvailable(): Promise<boolean>;
  generateHardwareKey(): Promise<string>;
  getAttestation(challenge: string, hardwareKeyTag: string): Promise<string>;
  generateHardwareSignatureWithAssertion(
    clientData: string,
    hardwareKeyTag: string,
  ): Promise<string>;
}

export const pagopaAppAttest: AppAttestNative = {
  isAttestationServiceAvailable,
  generateHardwareKey,
  getAttestation,
  generateHardwareSignatureWithAssertion,
};

// Where the key ID and its attestation are kept. Neither is secret: the private key never leaves
// the Secure Enclave.
export interface AppAttestKeyFile {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
}

// A JSON file in device_only/: an App Attest key works only on the device that
// made it, so it is never backed up (bingle_ux_rn#143).
export const appAttestKeyFile = (): AppAttestKeyFile => {
  const path = () => deviceFilePath('app_attest_key.json');
  return {
    read: async () => {
      const file = await path();
      return (await RNFS.exists(file)) ? RNFS.readFile(file, 'utf8') : null;
    },
    write: async text => {
      await RNFS.writeFile(await path(), text, 'utf8');
    },
  };
};

interface StoredKey {
  readonly keyId: string;
  readonly attestation: string;
}

const parseStoredKey = (text: string | null): StoredKey | null => {
  if (text === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null) {
      const { keyId, attestation } = value as Record<string, unknown>;
      if (
        typeof keyId === 'string' &&
        keyId.length > 0 &&
        typeof attestation === 'string' &&
        attestation.length > 0
      ) {
        return { keyId, attestation };
      }
    }
  } catch {
    // An unreadable file is replaced by a new key.
  }
  return null;
};

export class AppAttestUnsupportedError extends Error {
  constructor() {
    super('App Attest is not supported on this device');
    this.name = 'AppAttestUnsupportedError';
  }
}

export class AppAttestDevice {
  readonly #native: AppAttestNative;
  readonly #file: AppAttestKeyFile;

  constructor(native: AppAttestNative, file: AppAttestKeyFile) {
    this.#native = native;
    this.#file = file;
  }

  // False on the Simulator, on devices without the Secure Enclave, and before iOS 14. The service
  // can't register such a device, so onboarding shows the integrity failure state (bingle_ux_rn#89).
  async isSupported(): Promise<boolean> {
    if (Platform.OS !== 'ios') {
      return false;
    }
    try {
      return await this.#native.isAttestationServiceAvailable();
    } catch {
      return false;
    }
  }

  // The `app_attest` evidence for one request: the install's key and attestation, and an
  // assertion over `clientData`. If the stored key can no longer sign (App Attest keys can be
  // invalidated, e.g. by a restore onto another device), a new key is attested once and used.
  async evidence(clientData: string): Promise<AppAttestEvidence> {
    if (!(await this.isSupported())) {
      throw new AppAttestUnsupportedError();
    }
    const stored = parseStoredKey(await this.#file.read());
    if (stored !== null) {
      try {
        return await this.#assert(stored, clientData);
      } catch {
        // Fall through to a new key.
      }
    }
    return this.#assert(await this.#newKey(), clientData);
  }

  async #newKey(): Promise<StoredKey> {
    const keyId = await this.#native.generateHardwareKey();
    const attestation = await this.#native.getAttestation(
      attestationChallenge(keyId),
      keyId,
    );
    const key = { keyId, attestation };
    await this.#file.write(JSON.stringify(key));
    return key;
  }

  async #assert(key: StoredKey, clientData: string): Promise<AppAttestEvidence> {
    const assertion =
      await this.#native.generateHardwareSignatureWithAssertion(
        clientData,
        key.keyId,
      );
    return {
      key_id: key.keyId,
      attestation: key.attestation,
      assertion,
    };
  }
}
