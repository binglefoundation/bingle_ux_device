// Terms of Use acceptance (issue #35): persistence, re-prompt on a version
// bump, and the build policy. See src/api/terms.ts.
import RNFS from 'react-native-fs';
import * as buildConfigModule from '../src/api/applicationBuildConfig';
import { ApplicationBuildConfig } from '../src/api/applicationBuildConfig';
import {
  loadTermsAcceptance,
  saveTermsAcceptance,
  termsAcceptanceRequired,
} from '../src/api/terms';
import { TERMS_VERSION } from '../src/legal/terms';

const config = (over: Partial<ApplicationBuildConfig>) =>
  jest
    .spyOn(buildConfigModule, 'loadApplicationBuildConfig')
    .mockResolvedValue({
      fundingMode: 'selfFunded',
      notifyGatewayUrl: null,
      env: 'sandbox',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
      reportingPolicy: 'On',
      reportHandle: null,
      eulaPolicy: 'On',
      localBlockPolicy: 'On',
      globalBlockPolicy: 'On',
      communityGuidelinesUrl: null,
      iosBundleId: null,
      registrarUrl: null,
      buildNumber: null,
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
      ...over,
    });

const stored = (value: unknown) => {
  (RNFS.exists as jest.Mock).mockResolvedValue(value !== undefined);
  (RNFS.readFile as jest.Mock).mockResolvedValue(JSON.stringify(value));
};

describe('terms acceptance', () => {
  beforeEach(() => {
    (RNFS.exists as jest.Mock).mockReset();
    (RNFS.readFile as jest.Mock).mockReset();
    (RNFS.writeFile as jest.Mock).mockReset();
    (RNFS.mkdir as jest.Mock).mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('persists the accepted version and time', async () => {
    await saveTermsAcceptance(3, 1234);

    expect(RNFS.mkdir).toHaveBeenCalled();
    const [path, written] = (RNFS.writeFile as jest.Mock).mock.calls[0];
    expect(path).toMatch(/terms_acceptance\.json$/);
    expect(JSON.parse(written)).toEqual({ version: 3, acceptedAt: 1234 });

    stored({ version: 3, acceptedAt: 1234 });
    await expect(loadTermsAcceptance()).resolves.toEqual({
      version: 3,
      acceptedAt: 1234,
    });
  });

  it('requires acceptance on first run', async () => {
    config({});
    stored(undefined);
    await expect(termsAcceptanceRequired()).resolves.toBe(true);
  });

  it('does not re-prompt once the current version is accepted', async () => {
    config({});
    stored({ version: TERMS_VERSION, acceptedAt: 1 });
    await expect(termsAcceptanceRequired()).resolves.toBe(false);
  });

  it('re-prompts when the bundled version is newer than the accepted one', async () => {
    config({});
    stored({ version: TERMS_VERSION - 1, acceptedAt: 1 });
    await expect(termsAcceptanceRequired()).resolves.toBe(true);
  });

  it('treats a corrupt record as not accepted', async () => {
    config({});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    (RNFS.exists as jest.Mock).mockResolvedValue(true);
    (RNFS.readFile as jest.Mock).mockResolvedValue('not json');
    await expect(termsAcceptanceRequired()).resolves.toBe(true);
  });

  it('skips the gate when the build policy is off', async () => {
    config({ eulaPolicy: 'Off' });
    stored(undefined);
    await expect(termsAcceptanceRequired()).resolves.toBe(false);
  });
});
