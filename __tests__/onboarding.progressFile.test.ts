import RNFS from 'react-native-fs';
import { progressFile } from '../src/onboarding/progressFile';

const fs = RNFS as unknown as {
  exists: jest.Mock;
  readFile: jest.Mock;
  writeFile: jest.Mock;
  unlink?: jest.Mock;
};

const mainnet = () => progressFile(async () => 'mainnet');

describe('progressFile', () => {
  beforeEach(() => {
    fs.unlink = jest.fn(async () => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('writes progress as JSON and reads it back', async () => {
    const progress = { address: 'ADDR', handle: 'fred', beta: false };
    await mainnet().write(progress);
    const [path, text] = fs.writeFile.mock.calls[0];
    expect(path).toMatch(/\/device_only\/onboarding_progress_mainnet\.json$/);
    const store = mainnet();
    fs.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce(text);
    await expect(store.read()).resolves.toEqual(progress);
  });

  it('keeps each network in its own file (bingle_ux_rn#134)', async () => {
    const progress = { address: 'ADDR', handle: 'fred', beta: false };
    await progressFile(async () => 'testnet').write(progress);
    await mainnet().write(progress);
    await progressFile(async () => null).write(progress);
    expect(fs.writeFile.mock.calls.map(([path]) => path)).toEqual([
      expect.stringMatching(
        /\/device_only\/onboarding_progress_testnet\.json$/,
      ),
      expect.stringMatching(
        /\/device_only\/onboarding_progress_mainnet\.json$/,
      ),
      expect.stringMatching(
        /\/device_only\/onboarding_progress_unknown\.json$/,
      ),
    ]);
  });

  it('removes the old shared file once, without reading it', async () => {
    fs.exists.mockImplementation(async (path: string) =>
      path.endsWith('/device_only/onboarding_progress.json'),
    );
    const store = mainnet();
    await expect(store.read()).resolves.toBeNull();
    await store.read();
    expect(fs.unlink).toHaveBeenCalledTimes(1);
    expect(fs.unlink).toHaveBeenCalledWith(
      expect.stringMatching(/\/device_only\/onboarding_progress\.json$/),
    );
    expect(fs.readFile).not.toHaveBeenCalled();
    fs.exists.mockImplementation(async () => true);
  });

  it('reads no progress when the file is missing or unreadable', async () => {
    const store = mainnet();
    fs.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    await expect(store.read()).resolves.toBeNull();
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce('{not json');
    await expect(store.read()).resolves.toBeNull();
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce('{"handle":"fred"}');
    await expect(store.read()).resolves.toBeNull();
  });

  it('removes the file on clear', async () => {
    fs.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await mainnet().clear();
    expect(fs.unlink).toHaveBeenCalledWith(
      expect.stringMatching(
        /\/device_only\/onboarding_progress_mainnet\.json$/,
      ),
    );
  });
});
