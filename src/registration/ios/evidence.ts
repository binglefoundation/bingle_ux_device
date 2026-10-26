// The iOS registration evidence the registration service (registration_service) verifies: its
// `IosEvidence` schema in docs/openapi.yaml. The strings and the appAccountToken derivation here
// must match that service byte for byte (issue #90); the tests pin both to the service's own test
// vectors.
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';

// What the registration is bound to: the new address and the handle exactly as sent.
export interface RegistrationBinding {
  readonly address: string;
  readonly handle: string;
}

export interface AppAttestEvidence {
  // Base64, as App Attest returns them.
  readonly key_id: string;
  // Sent with every request until the service has recorded the key; it ignores it after.
  readonly attestation: string;
  readonly assertion: string;
}

export interface IosEvidence {
  readonly app_attest: AppAttestEvidence;
  // The signed AppTransaction (JWS).
  readonly app_transaction: string;
  // The registration purchase's signed Transaction (JWS); absent for an invite registration, and
  // for beta without a paywall.
  readonly transaction?: string;
}

// The challenge App Attest attests a new key with (hashed with SHA-256 by the native module):
// fixed per key, so the same attestation can be resent until the service records the key.
export const attestationChallenge = (keyId: string): string =>
  `bingle-app-attest:v1:${keyId}`;

// The client data each registration request's assertion signs (hashed with SHA-256 by the native
// module): the address, the handle as sent, and the install's appTransactionID.
export const registrationClientData = (
  binding: RegistrationBinding,
  appTransactionId: string,
): string =>
  [
    'bingle-registration:v1',
    binding.address,
    binding.handle,
    appTransactionId,
  ].join('\n');

// The appAccountToken a registration purchase carries, binding it to the address: the first 16
// bytes of SHA-256(address), with the RFC 9562 version 8 and variant bits set, as a lowercase UUID.
export const appAccountTokenFor = (address: string): string => {
  const bytes = sha256(utf8ToBytes(address)).slice(0, 16);
  // Setting the UUID version and variant bits needs bitwise operations.
  // eslint-disable-next-line no-bitwise
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  // eslint-disable-next-line no-bitwise
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const digits = bytesToHex(bytes);
  return [
    digits.slice(0, 8),
    digits.slice(8, 12),
    digits.slice(12, 16),
    digits.slice(16, 20),
    digits.slice(20, 32),
  ].join('-');
};
