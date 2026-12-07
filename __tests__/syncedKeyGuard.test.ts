// Asking before a new or restored account replaces a key the user syncs
// through iCloud Keychain (issue bingle_ux_rn#179, bingle_rust #452).
import { Alert, AlertButton } from 'react-native';
import { client, SyncedKeyWouldBeReplacedError } from '../src/api/client';
import {
  confirmReplaceWithAlert,
  ReplaceCancelledError,
  shortAddress,
  withSyncedKeyConsent,
} from '../src/api/syncedKeyGuard';

describe('withSyncedKeyConsent', () => {
  it("doesn't ask when nothing would be replaced", async () => {
    const op = jest.fn(async (_replace: boolean) => 'done');
    const confirm = jest.fn(async () => true);
    await expect(withSyncedKeyConsent(op, confirm)).resolves.toBe('done');
    expect(op).toHaveBeenCalledWith(false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks, naming the stored account, then replaces', async () => {
    const op = jest
      .fn(async (_replace: boolean) => 'done')
      .mockRejectedValueOnce(new SyncedKeyWouldBeReplacedError('STORED'));
    const confirm = jest.fn(async () => true);
    await expect(withSyncedKeyConsent(op, confirm)).resolves.toBe('done');
    expect(confirm).toHaveBeenCalledWith('STORED');
    expect(op.mock.calls).toEqual([[false], [true]]);
  });

  it('keeps the synced key when the user cancels', async () => {
    const op = jest
      .fn(async (_replace: boolean) => 'done')
      .mockRejectedValueOnce(new SyncedKeyWouldBeReplacedError('STORED'));
    await expect(
      withSyncedKeyConsent(op, async () => false),
    ).rejects.toBeInstanceOf(ReplaceCancelledError);
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('passes any other failure on', async () => {
    const failure = new Error('NoBlockchain');
    const op = jest.fn(async () => {
      throw failure;
    });
    await expect(withSyncedKeyConsent(op, async () => true)).rejects.toBe(
      failure,
    );
  });
});

describe('confirmReplaceWithAlert', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const keyStorage = (backedUp: boolean) => ({
    backend: 'keychain' as const,
    device_only: false,
    sync_choice_pending: false,
    phrase_backed_up: backedUp,
    reinstall_detected: true,
    stored_address: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    install_count: 2,
    last_install_at: null,
  });

  const answer = async (button: string, backedUp: boolean) => {
    jest
      .spyOn(client, 'keyStorageStatus')
      .mockResolvedValue(keyStorage(backedUp));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const result = confirmReplaceWithAlert('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    // The status read comes before the alert.
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
    const [, message, buttons] = alert.mock.calls[alert.mock.calls.length - 1];
    (buttons as AlertButton[]).find(b => b.text === button)!.onPress!();
    return { result: await result, message: message as string };
  };

  it('replaces on all devices only when the user says so', async () => {
    const replaced = await answer('Replace on all devices', true);
    expect(replaced.result).toBe(true);
    expect(replaced.message).toContain(
      shortAddress('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    );
    expect(replaced.message).toContain('every device');
    const kept = await answer('Cancel', true);
    expect(kept.result).toBe(false);
  });

  it('suggests backing up the phrase first when it is not confirmed', async () => {
    const { message } = await answer('Cancel', false);
    expect(message).toContain('Continue with this account');
    const backedUp = await answer('Cancel', true);
    expect(backedUp.message).not.toContain('Continue with this account');
  });
});
