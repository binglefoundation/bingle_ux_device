// How the app's files are stored on the device (issues bingle_ux_rn#37 and bingle_ux_rn#143).
//
// - Protection class (bingle_ux_rn#37): the state directory, and so every file created in
//   it, gets `NSFileProtectionCompleteUntilFirstUserAuthentication`. The engine
//   saves the state file by renaming a temp file over it, and the temp file
//   takes the directory's class, so no per-save step is needed.
// - Device backups (bingle_ux_rn#143): the user chooses whether the state directory goes
//   into iCloud and computer backups. The flag is set on the directory, which
//   covers everything inside, renamed files included. New installs start
//   device-only; installs that already had a state file keep backups on.
// - Device files: the push registration, the App Attest key and onboarding
//   progress belong to this device, so they live in `device_only/`, which is
//   never backed up.
//
// On Android the files move too, but there is nothing to set: the app already
// has `android:allowBackup="false"`.
import { NativeModules, Platform } from 'react-native';
import RNFS from 'react-native-fs';

type FileStorageModule = {
  setProtectionClass(path: string): Promise<void>;
  setExcludedFromBackup(path: string, excluded: boolean): Promise<void>;
  protectionClass(path: string): Promise<string | null>;
  isExcludedFromBackup(path: string): Promise<boolean>;
};

const nativeModule = (): FileStorageModule | null =>
  Platform.OS === 'ios'
    ? ((NativeModules.BingleFileStorage as FileStorageModule | undefined) ??
      null)
    : null;

// The same per-platform directory as the identity state (client.ts getStateDir).
function stateDir(): string {
  return Platform.OS === 'ios'
    ? `${RNFS.LibraryDirectoryPath}/Application Support`
    : RNFS.DocumentDirectoryPath;
}

export const deviceOnlyDir = (): string => `${stateDir()}/device_only`;

const preferencePath = (): string =>
  `${deviceOnlyDir()}/backup_preference.json`;

// Files written before `device_only/` existed, moved there once.
const DEVICE_FILES = [
  'notify_registration.json',
  'notify_last_token.txt',
  'app_attest_key.json',
];
const isDeviceFile = (name: string): boolean =>
  DEVICE_FILES.includes(name) ||
  (name.startsWith('onboarding_progress') && name.endsWith('.json'));

let ready: Promise<void> | null = null;

// Creates `device_only/` and moves the device files into it, once per launch.
// A failed move is logged and retried at the next launch.
const ensureDeviceOnlyDir = (): Promise<void> => {
  ready ??= (async () => {
    const dir = deviceOnlyDir();
    if (!(await RNFS.exists(dir))) {
      await RNFS.mkdir(dir);
    }
    const entries = await RNFS.readDir(stateDir());
    for (const entry of entries) {
      if (!entry.isFile() || !isDeviceFile(entry.name)) {
        continue;
      }
      const target = `${dir}/${entry.name}`;
      try {
        if (await RNFS.exists(target)) {
          await RNFS.unlink(entry.path);
        } else {
          await RNFS.moveFile(entry.path, target);
        }
      } catch (error) {
        console.warn(`Could not move ${entry.name} to device_only:`, error);
      }
    }
    await nativeModule()?.setExcludedFromBackup(dir, true);
  })().catch(error => {
    ready = null;
    throw error;
  });
  return ready;
};

// The path of a device file, after `device_only/` is ready.
export const deviceFilePath = async (name: string): Promise<string> => {
  await ensureDeviceOnlyDir();
  return `${deviceOnlyDir()}/${name}`;
};

const readPreference = async (): Promise<boolean | null> => {
  try {
    if (!(await RNFS.exists(preferencePath()))) {
      return null;
    }
    const parsed = JSON.parse(await RNFS.readFile(preferencePath(), 'utf8'));
    return typeof parsed?.include === 'boolean' ? parsed.include : null;
  } catch (error) {
    console.warn('Could not read the backup preference:', error);
    return null;
  }
};

const writePreference = (include: boolean): Promise<void> =>
  RNFS.writeFile(preferencePath(), JSON.stringify({ include }), 'utf8');

// An install from before this setting: it has an identity state file.
const hasStateFile = async (): Promise<boolean> =>
  (await RNFS.readDir(stateDir())).some(
    entry => entry.isFile() && entry.name.startsWith('bingle_state'),
  );

const stateFileClasses = async (module: FileStorageModule): Promise<string> => {
  const entries = (await RNFS.readDir(stateDir())).filter(
    entry => entry.isFile() && entry.name.startsWith('bingle_state'),
  );
  const classes = await Promise.all(
    entries.map(
      async entry =>
        `${entry.name} ${(await module.protectionClass(entry.path)) ?? 'no class'}`,
    ),
  );
  return classes.join(', ');
};

const apply = async (
  module: FileStorageModule,
  include: boolean,
): Promise<void> => {
  await module.setProtectionClass(stateDir());
  await module.setExcludedFromBackup(stateDir(), !include);
};

// Run at start-up before the state file is first written, so a new install is
// told apart from an existing one. Never blocks start-up: a failure is logged.
export const prepareDeviceStorage = async (): Promise<void> => {
  try {
    await ensureDeviceOnlyDir();
    const module = nativeModule();
    if (module === null) {
      return;
    }
    // Read before `apply` resets it: the class the engine's last save left on
    // the state file, to check on a device (bingle_rust #459 section 7).
    const saved = await stateFileClasses(module);
    let include = await readPreference();
    if (include === null) {
      include = await hasStateFile();
      await writePreference(include);
    }
    await apply(module, include);
    console.info(
      `Device storage: backups ${include ? 'on' : 'off'}, state directory ${
        (await module.protectionClass(stateDir())) ?? 'no class'
      }, excluded from backup ${await module.isExcludedFromBackup(
        stateDir(),
      )}, state files as last saved: ${saved || 'none'}`,
    );
  } catch (error) {
    console.warn('Could not set up device storage:', error);
  }
};

// Whether the state directory goes into device backups, or null where the app
// has no such choice (Android, or a build without the native module).
export const includeInBackups = async (): Promise<boolean | null> => {
  if (nativeModule() === null) {
    return null;
  }
  return (await readPreference()) ?? false;
};

export const setIncludeInBackups = async (include: boolean): Promise<void> => {
  const module = nativeModule();
  if (module === null) {
    return;
  }
  await ensureDeviceOnlyDir();
  await apply(module, include);
  await writePreference(include);
};
