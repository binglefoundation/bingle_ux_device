// The iOS registration evidence the registration service (registration_service) verifies: its
// `IosEvidence` schema in docs/openapi.yaml. The strings here must match that service byte for byte
// (issue #90); the tests pin them to the service's own test vectors.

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
