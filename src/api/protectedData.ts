// The device's protected data (issue bingle_ux_rn#142), from the BingleProtectedData native
// module: the sealed state file's key is readable only while the device is
// unlocked. Elsewhere (Android, or a build without the module) it is always
// available and never changes.
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

type ProtectedDataModule = {
  isProtectedDataAvailable(): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
};

type ProtectedDataEvents = {
  'bingle:protectedDataWillBecomeUnavailable': [];
  'bingle:protectedDataDidBecomeAvailable': [];
};

const nativeModule = (): ProtectedDataModule | null =>
  Platform.OS === 'ios'
    ? ((NativeModules.BingleProtectedData as ProtectedDataModule | undefined) ??
      null)
    : null;

// Whether the device is unlocked now (or has no such protection).
export const isProtectedDataAvailable = async (): Promise<boolean> => {
  const module = nativeModule();
  return module === null ? true : module.isProtectedDataAvailable();
};

// Calls `willLock` as the device locks and `didUnlock` once it unlocks.
// Returns the unsubscribe.
export const onProtectedDataChange = (handlers: {
  willLock: () => void;
  didUnlock: () => void;
}): (() => void) => {
  const module = nativeModule();
  if (module === null) {
    return () => {};
  }
  const emitter = new NativeEventEmitter<ProtectedDataEvents>(module as never);
  const subscriptions = [
    emitter.addListener(
      'bingle:protectedDataWillBecomeUnavailable',
      handlers.willLock,
    ),
    emitter.addListener(
      'bingle:protectedDataDidBecomeAvailable',
      handlers.didUnlock,
    ),
  ];
  return () => subscriptions.forEach(subscription => subscription.remove());
};
