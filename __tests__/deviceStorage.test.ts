// Device storage (issues bingle_ux_rn#37 and bingle_ux_rn#143): the protection class, the device backup
// choice and the device_only/ directory.
const STATE_DIR = '/tmp/Application Support';
const DEVICE_ONLY = `${STATE_DIR}/device_only`;

type FakeFs = Map<string, string>;

// An in-memory react-native-fs over `files` (path -> contents); directories are
// implied by the paths under them, plus `dirs`.
const useFakeFs = (files: FakeFs, dirs: Set<string>) => {
  const RNFS = require('react-native-fs');
  RNFS.exists.mockImplementation(
    async (path: string) => files.has(path) || dirs.has(path),
  );
  RNFS.mkdir.mockImplementation(async (path: string) => {
    dirs.add(path);
  });
  RNFS.readFile.mockImplementation(async (path: string) => {
    const text = files.get(path);
    if (text === undefined) {
      throw new Error(`ENOENT ${path}`);
    }
    return text;
  });
  RNFS.writeFile.mockImplementation(async (path: string, text: string) => {
    files.set(path, text);
  });
  RNFS.unlink.mockImplementation(async (path: string) => {
    files.delete(path);
  });
  RNFS.moveFile.mockImplementation(async (from: string, to: string) => {
    files.set(to, files.get(from) ?? '');
    files.delete(from);
  });
  RNFS.readDir.mockImplementation(async (dir: string) =>
    [...files.keys()]
      .filter(path => path.startsWith(`${dir}/`))
      .map(path => path.slice(dir.length + 1))
      .filter(name => !name.includes('/'))
      .map(name => ({
        name,
        path: `${dir}/${name}`,
        isFile: () => true,
      })),
  );
  return RNFS;
};

const nativeModule = () => ({
  setProtectionClass: jest.fn(
    async (_path: string): Promise<void> => undefined,
  ),
  setExcludedFromBackup: jest.fn(
    async (_path: string, _excluded: boolean): Promise<void> => undefined,
  ),
  protectionClass: jest.fn(
    async () => 'NSFileProtectionCompleteUntilFirstUserAuthentication',
  ),
  isExcludedFromBackup: jest.fn(async () => true),
});

// The module on iOS, with `native` as BingleFileStorage, or none. Each test gets
// a fresh copy (beforeEach), since it sets device_only/ up once per launch.
const load = (native: ReturnType<typeof nativeModule> | null) => {
  const reactNative = require('react-native');
  reactNative.Platform.OS = 'ios';
  reactNative.NativeModules.BingleFileStorage = native ?? undefined;
  return require('../src/api/deviceStorage');
};

describe('device storage', () => {
  let info: jest.SpyInstance;

  beforeEach(() => {
    jest.resetModules();
    info = jest.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  afterEach(() => {
    info.mockRestore();
    jest.restoreAllMocks();
  });

  test('a new install starts with device backups off', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/terms_acceptance.json`, '{}'],
    ]);
    useFakeFs(files, new Set([STATE_DIR]));
    const native = nativeModule();
    const storage = load(native);

    await storage.prepareDeviceStorage();

    expect(native.setProtectionClass).toHaveBeenCalledWith(STATE_DIR);
    expect(native.setExcludedFromBackup).toHaveBeenCalledWith(STATE_DIR, true);
    expect(native.setExcludedFromBackup).toHaveBeenCalledWith(
      DEVICE_ONLY,
      true,
    );
    expect(
      JSON.parse(files.get(`${DEVICE_ONLY}/backup_preference.json`)!),
    ).toEqual({
      include: false,
    });
    expect(await storage.includeInBackups()).toBe(false);
  });

  test('an existing install keeps device backups on', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/bingle_state_testnet.json`, 'sealed'],
    ]);
    useFakeFs(files, new Set([STATE_DIR]));
    const native = nativeModule();
    const storage = load(native);

    await storage.prepareDeviceStorage();

    expect(native.setExcludedFromBackup).toHaveBeenCalledWith(STATE_DIR, false);
    expect(await storage.includeInBackups()).toBe(true);
  });

  test('a saved choice wins over the install check', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/bingle_state_testnet.json`, 'sealed'],
      [`${DEVICE_ONLY}/backup_preference.json`, '{"include":false}'],
    ]);
    useFakeFs(files, new Set([STATE_DIR, DEVICE_ONLY]));
    const native = nativeModule();
    const storage = load(native);

    await storage.prepareDeviceStorage();

    expect(native.setExcludedFromBackup).toHaveBeenCalledWith(STATE_DIR, true);
  });

  test('moves the device files into device_only once', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/notify_registration.json`, 'registration'],
      [`${STATE_DIR}/app_attest_key.json`, 'attest'],
      [`${STATE_DIR}/onboarding_progress_mainnet.json`, 'progress'],
      [`${STATE_DIR}/bingle_state_mainnet.json`, 'sealed'],
      [`${STATE_DIR}/read_state_mainnet.json`, 'read'],
    ]);
    const RNFS = useFakeFs(files, new Set([STATE_DIR]));
    const storage = load(nativeModule());

    expect(await storage.deviceFilePath('app_attest_key.json')).toBe(
      `${DEVICE_ONLY}/app_attest_key.json`,
    );
    await storage.deviceFilePath('notify_registration.json');

    expect([...files.keys()].sort()).toEqual(
      [
        `${DEVICE_ONLY}/app_attest_key.json`,
        `${DEVICE_ONLY}/notify_registration.json`,
        `${DEVICE_ONLY}/onboarding_progress_mainnet.json`,
        `${STATE_DIR}/bingle_state_mainnet.json`,
        `${STATE_DIR}/read_state_mainnet.json`,
      ].sort(),
    );
    expect(files.get(`${DEVICE_ONLY}/app_attest_key.json`)).toBe('attest');
    expect(RNFS.moveFile).toHaveBeenCalledTimes(3);
  });

  test('keeps a device file already moved, dropping the stale copy', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/app_attest_key.json`, 'stale'],
      [`${DEVICE_ONLY}/app_attest_key.json`, 'current'],
    ]);
    useFakeFs(files, new Set([STATE_DIR, DEVICE_ONLY]));
    const storage = load(nativeModule());

    await storage.deviceFilePath('app_attest_key.json');

    expect(files.has(`${STATE_DIR}/app_attest_key.json`)).toBe(false);
    expect(files.get(`${DEVICE_ONLY}/app_attest_key.json`)).toBe('current');
  });

  test('turning backups on clears the flag and saves the choice', async () => {
    const files: FakeFs = new Map();
    useFakeFs(files, new Set([STATE_DIR]));
    const native = nativeModule();
    const storage = load(native);

    await storage.setIncludeInBackups(true);

    expect(native.setProtectionClass).toHaveBeenCalledWith(STATE_DIR);
    expect(native.setExcludedFromBackup).toHaveBeenCalledWith(STATE_DIR, false);
    expect(await storage.includeInBackups()).toBe(true);
  });

  test('a failed flag change leaves the saved choice alone', async () => {
    const files: FakeFs = new Map([
      [`${DEVICE_ONLY}/backup_preference.json`, '{"include":false}'],
    ]);
    useFakeFs(files, new Set([STATE_DIR, DEVICE_ONLY]));
    const native = nativeModule();
    native.setExcludedFromBackup.mockImplementation(
      async (path: string, excluded: boolean) => {
        if (path === STATE_DIR && !excluded) {
          throw new Error('denied');
        }
      },
    );
    const storage = load(native);

    await expect(storage.setIncludeInBackups(true)).rejects.toThrow('denied');
    expect(await storage.includeInBackups()).toBe(false);
  });

  test('without the native module there is no choice, but the files still move', async () => {
    const files: FakeFs = new Map([
      [`${STATE_DIR}/notify_registration.json`, 'registration'],
    ]);
    useFakeFs(files, new Set([STATE_DIR]));
    const storage = load(null);

    await storage.prepareDeviceStorage();

    expect(await storage.includeInBackups()).toBeNull();
    expect(files.has(`${DEVICE_ONLY}/notify_registration.json`)).toBe(true);
    expect(files.has(`${DEVICE_ONLY}/backup_preference.json`)).toBe(false);
  });

  test('a failure never blocks start-up', async () => {
    useFakeFs(new Map(), new Set([STATE_DIR]));
    const native = nativeModule();
    native.setProtectionClass.mockRejectedValue(new Error('no access'));
    const warn = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const storage = load(native);

    await expect(storage.prepareDeviceStorage()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      'Could not set up device storage:',
      expect.any(Error),
    );
  });
});
