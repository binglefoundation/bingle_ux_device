// Terms of Use acceptance (issue bingle_ux_rn#35): persistence, re-prompt on a version
// bump, and the build policy. See src/api/terms.ts.
import RNFS from 'react-native-fs';
import * as buildConfigModule from '../src/api/applicationBuildConfig';
import { ApplicationBuildConfig } from '../src/api/applicationBuildConfig';
import {
  loadTermsAcceptance,
  saveTermsAcceptance,
  termsAcceptanceRequired,
} from '../src/api/terms';
import { TERMS_ID, TERMS_VERSION } from '../src/legal/terms';

const config = (over: Partial<ApplicationBuildConfig>) =>
  jest
    .spyOn(buildConfigModule, 'loadApplicationBuildConfig')
    .mockResolvedValue({
      fundingMode: 'selfFunded',
      notifyGatewayUrl: null,
      pushRegistration: false,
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
      ipv6TriangleTest: false,
      bestIpFamily: null,
      ageRestrictions: false,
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
    expect(JSON.parse(written)).toEqual({
      id: TERMS_ID,
      version: 3,
      acceptedAt: 1234,
    });

    stored({ id: TERMS_ID, version: 3, acceptedAt: 1234 });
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
    stored({ id: TERMS_ID, version: TERMS_VERSION, acceptedAt: 1 });
    await expect(termsAcceptanceRequired()).resolves.toBe(false);
  });

  it('re-prompts when the bundled version is newer than the accepted one', async () => {
    config({});
    stored({ id: TERMS_ID, version: TERMS_VERSION - 1, acceptedAt: 1 });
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

  // Issue bingle_ux_rn#224: acceptance records which terms it was of.
  it.each([
    ['other terms', { id: 'other', version: 99, acceptedAt: 1 }],
    ['terms with a malformed id', { id: 7, version: 99, acceptedAt: 1 }],
    ['terms with a null id', { id: null, version: 99, acceptedAt: 1 }],
    ['a record from before ids', { version: 99, acceptedAt: 1 }],
  ])('does not count acceptance of %s', async (_label, record) => {
    config({});
    stored(record);
    await expect(termsAcceptanceRequired()).resolves.toBe(true);
    await expect(loadTermsAcceptance()).resolves.toBeNull();
  });
});

// The same checks with terms that count records from before ids.
describe('terms acceptance in a flavour that accepts records without an id', () => {
  const load = () => {
    let loaded: {
      terms: typeof import('../src/api/terms');
      legal: typeof import('../src/legal/terms');
      fs: typeof RNFS;
    };
    jest.isolateModules(() => {
      jest.doMock('../application_terms.json', () =>
        jest.requireActual('../__fixtures__/flavours/locked/terms.json'),
      );
      jest.doMock('../src/api/applicationBuildConfig', () => ({
        loadApplicationBuildConfig: async () => ({ eulaPolicy: 'On' }),
      }));
      loaded = {
        terms: require('../src/api/terms'),
        legal: require('../src/legal/terms'),
        fs: require('react-native-fs'),
      };
    });
    return loaded!;
  };
  afterEach(() => {
    jest.dontMock('../application_terms.json');
    jest.dontMock('../src/api/applicationBuildConfig');
  });

  it.each([
    [
      'a version 3 record from before ids',
      { version: 3, acceptedAt: 1 },
      false,
    ],
    ['a version 2 record from before ids', { version: 2, acceptedAt: 1 }, true],
    ['its own record', { id: 'locked_app', version: 3, acceptedAt: 1 }, false],
    [
      'the network terms',
      { id: 'bingle_network', version: 99, acceptedAt: 1 },
      true,
    ],
  ])('given %s, asks again: %p', async (_label, record, required) => {
    const { terms, legal, fs } = load();
    expect(legal.TERMS_TITLE).toBe('Locked App Terms of Use');
    (fs.exists as jest.Mock).mockResolvedValue(true);
    (fs.readFile as jest.Mock).mockResolvedValue(JSON.stringify(record));
    await expect(terms.termsAcceptanceRequired()).resolves.toBe(required);
  });
});
