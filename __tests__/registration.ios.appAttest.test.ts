import { Platform } from 'react-native';
import {
  type AppAttestKeyFile,
  type AppAttestNative,
  AppAttestDevice,
  AppAttestUnsupportedError,
} from '../src/registration/ios/appAttest';

class MemoryKeyFile implements AppAttestKeyFile {
  text: string | null = null;
  async read(): Promise<string | null> {
    return this.text;
  }
  async write(text: string): Promise<void> {
    this.text = text;
  }
}

const fakeNative = (supported = true) => {
  let keys = 0;
  const native = {
    isAttestationServiceAvailable: jest.fn(async () => supported),
    generateHardwareKey: jest.fn(async () => {
      keys += 1;
      return `key-${keys}`;
    }),
    getAttestation: jest.fn(
      async (challenge: string, key: string) =>
        `attestation(${key},${challenge})`,
    ),
    generateHardwareSignatureWithAssertion: jest.fn(
      async (clientData: string, key: string) =>
        `assertion(${key},${clientData})`,
    ),
  } satisfies AppAttestNative;
  return native;
};

describe('AppAttestDevice', () => {
  const originalOs = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'ios';
  });
  afterAll(() => {
    Platform.OS = originalOs;
  });

  it('generates and attests a key once, then asserts with it', async () => {
    const native = fakeNative();
    const file = new MemoryKeyFile();
    const device = new AppAttestDevice(native, file);

    await expect(device.evidence('first')).resolves.toEqual({
      key_id: 'key-1',
      attestation: 'attestation(key-1,bingle-app-attest:v1:key-1)',
      assertion: 'assertion(key-1,first)',
    });
    // A later request (even from a new instance) reuses the stored key and attestation.
    await expect(
      new AppAttestDevice(native, file).evidence('second'),
    ).resolves.toEqual({
      key_id: 'key-1',
      attestation: 'attestation(key-1,bingle-app-attest:v1:key-1)',
      assertion: 'assertion(key-1,second)',
    });
    expect(native.generateHardwareKey).toHaveBeenCalledTimes(1);
    expect(native.getAttestation).toHaveBeenCalledTimes(1);
  });

  it('replaces a key that can no longer sign', async () => {
    const native = fakeNative();
    const file = new MemoryKeyFile();
    file.text = JSON.stringify({ keyId: 'stale', attestation: 'old' });
    native.generateHardwareSignatureWithAssertion.mockImplementationOnce(
      async () => {
        throw { message: 'GENERATION_ASSERTION_FAILED', userInfo: {} };
      },
    );
    const evidence = await new AppAttestDevice(native, file).evidence('data');
    expect(evidence.key_id).toBe('key-1');
    expect(JSON.parse(file.text ?? '')).toMatchObject({ keyId: 'key-1' });
  });

  it('replaces an unreadable key file', async () => {
    const native = fakeNative();
    const file = new MemoryKeyFile();
    file.text = 'not json';
    await expect(
      new AppAttestDevice(native, file).evidence('data'),
    ).resolves.toMatchObject({ key_id: 'key-1' });
  });

  it('reports unsupported devices (the Simulator) and refuses to build evidence', async () => {
    const device = new AppAttestDevice(fakeNative(false), new MemoryKeyFile());
    await expect(device.isSupported()).resolves.toBe(false);
    await expect(device.evidence('data')).rejects.toBeInstanceOf(
      AppAttestUnsupportedError,
    );
  });

  it('treats a failing availability check as unsupported', async () => {
    const native = fakeNative();
    native.isAttestationServiceAvailable.mockRejectedValueOnce({
      message: 'UNSUPPORTED_IOS_VERSION',
    });
    await expect(
      new AppAttestDevice(native, new MemoryKeyFile()).isSupported(),
    ).resolves.toBe(false);
  });

  it('is unsupported off iOS', async () => {
    Platform.OS = 'android';
    await expect(
      new AppAttestDevice(fakeNative(), new MemoryKeyFile()).isSupported(),
    ).resolves.toBe(false);
  });
});
