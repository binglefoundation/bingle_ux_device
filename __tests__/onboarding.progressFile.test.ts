import RNFS from 'react-native-fs';
import { progressFile } from '../src/onboarding/progressFile';

const fs = RNFS as unknown as {
  exists: jest.Mock;
  readFile: jest.Mock;
  writeFile: jest.Mock;
  unlink?: jest.Mock;
};

describe('progressFile', () => {
  beforeEach(() => {
    fs.unlink = jest.fn(async () => undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('writes progress as JSON and reads it back', async () => {
    const progress = { address: 'ADDR', handle: 'fred', beta: false };
    await progressFile().write(progress);
    const [path, text] = fs.writeFile.mock.calls[0];
    expect(path).toMatch(/onboarding_progress\.json$/);
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce(text);
    await expect(progressFile().read()).resolves.toEqual(progress);
  });

  it('reads no progress when the file is missing or unreadable', async () => {
    fs.exists.mockResolvedValueOnce(false);
    await expect(progressFile().read()).resolves.toBeNull();
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce('{not json');
    await expect(progressFile().read()).resolves.toBeNull();
    fs.exists.mockResolvedValueOnce(true);
    fs.readFile.mockResolvedValueOnce('{"handle":"fred"}');
    await expect(progressFile().read()).resolves.toBeNull();
  });

  it('removes the file on clear', async () => {
    fs.exists.mockResolvedValueOnce(true);
    await progressFile().clear();
    expect(fs.unlink).toHaveBeenCalledWith(
      expect.stringMatching(/onboarding_progress\.json$/),
    );
  });
});
