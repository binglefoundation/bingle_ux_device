import RNFS from 'react-native-fs';
import * as applicationBuildConfig from '../src/api/applicationBuildConfig';
import { ApplicationBuildConfig } from '../src/api/applicationBuildConfig';
import {
  applyBoolPolicy,
  applySfPolicy,
  sfModeToGates,
  gatesToSfMode,
  getEffectiveMessaging,
  resolveStoreAndForward,
} from '../src/api/messagingSettings';

const buildConfig = (
  over: Partial<ApplicationBuildConfig>,
): ApplicationBuildConfig => ({
  fundingMode: 'selfFunded',
  notifyGatewayUrl: 'https://gw.example',
  pushRegistration: false,
  env: 'sandbox',
  notifyPolicy: 'DefaultOff',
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

describe('messaging policy engine', () => {
  describe('applyBoolPolicy', () => {
    it('locks On/Off regardless of the persisted user value', () => {
      expect(applyBoolPolicy('On', false)).toEqual({
        value: true,
        editable: false,
      });
      expect(applyBoolPolicy('Off', true)).toEqual({
        value: false,
        editable: false,
      });
    });

    it('uses the policy default when there is no user value', () => {
      expect(applyBoolPolicy('DefaultOn', undefined)).toEqual({
        value: true,
        editable: true,
      });
      expect(applyBoolPolicy('DefaultOff', undefined)).toEqual({
        value: false,
        editable: true,
      });
    });

    it('honors the persisted user value under a Default* policy', () => {
      expect(applyBoolPolicy('DefaultOff', true)).toEqual({
        value: true,
        editable: true,
      });
      expect(applyBoolPolicy('DefaultOn', false)).toEqual({
        value: false,
        editable: true,
      });
    });
  });

  describe('applySfPolicy', () => {
    it('locks On -> both and Off -> none', () => {
      expect(applySfPolicy('On', 'none')).toEqual({
        mode: 'both',
        editable: false,
      });
      expect(applySfPolicy('Off', 'both')).toEqual({
        mode: 'none',
        editable: false,
      });
    });

    it('defaults and honors the user mode under a Default* policy', () => {
      expect(applySfPolicy('DefaultOff', undefined)).toEqual({
        mode: 'none',
        editable: true,
      });
      expect(applySfPolicy('DefaultOn', undefined)).toEqual({
        mode: 'both',
        editable: true,
      });
      expect(applySfPolicy('DefaultOff', 'send')).toEqual({
        mode: 'send',
        editable: true,
      });
    });
  });

  describe('sfModeToGates / gatesToSfMode', () => {
    it('maps every mode to gates and back', () => {
      const modes = ['both', 'send', 'receive', 'none'] as const;
      for (const mode of modes) {
        const { send, receive } = sfModeToGates(mode);
        expect(gatesToSfMode(send, receive)).toBe(mode);
      }
    });

    it('produces the expected gate pairs', () => {
      expect(sfModeToGates('both')).toEqual({ send: true, receive: true });
      expect(sfModeToGates('send')).toEqual({ send: true, receive: false });
      expect(sfModeToGates('receive')).toEqual({ send: false, receive: true });
      expect(sfModeToGates('none')).toEqual({ send: false, receive: false });
    });
  });

  describe('resolveStoreAndForward', () => {
    it('shows the control and honours the user value by default', () => {
      expect(resolveStoreAndForward('DefaultOff', 'show', 'send')).toEqual({
        mode: 'send',
        editable: true,
        visible: true,
      });
      expect(resolveStoreAndForward('On', 'show', 'none')).toEqual({
        mode: 'both',
        editable: false,
        visible: true,
      });
    });

    it('hides the control and applies the policy value over any user value', () => {
      expect(resolveStoreAndForward('DefaultOn', 'hide', 'none')).toEqual({
        mode: 'both',
        editable: false,
        visible: false,
      });
      expect(resolveStoreAndForward('DefaultOff', 'hide', 'both')).toEqual({
        mode: 'none',
        editable: false,
        visible: false,
      });
      expect(resolveStoreAndForward('On', 'hide', undefined)).toEqual({
        mode: 'both',
        editable: false,
        visible: false,
      });
    });
  });

  describe('getEffectiveMessaging', () => {
    afterEach(() => {
      (RNFS.readFile as jest.Mock).mockReset();
      (RNFS.exists as jest.Mock).mockReset();
      jest.restoreAllMocks();
    });

    it('falls back to the policy defaults when no prefs are stored', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(
          buildConfig({
            notifyPolicy: 'DefaultOff',
            storeAndForwardPolicy: 'DefaultOff',
          }),
        );
      (RNFS.exists as jest.Mock).mockResolvedValue(false);

      const eff = await getEffectiveMessaging('testnet');
      expect(eff.notify).toEqual({ value: false, editable: true });
      expect(eff.storeAndForward).toEqual({
        mode: 'none',
        editable: true,
        visible: true,
      });
      expect(eff.notifyGatewayUrl).toBe('https://gw.example');
    });

    it('layers persisted prefs over the policy default', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(
          buildConfig({
            notifyPolicy: 'DefaultOff',
            storeAndForwardPolicy: 'DefaultOff',
            storeAndForwardPollIntervalSecs: 600,
          }),
        );
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ notify: true, storeAndForward: 'send' }),
      );

      const eff = await getEffectiveMessaging('mainnet');
      expect(eff.notify.value).toBe(true);
      expect(eff.storeAndForward.mode).toBe('send');
      expect(eff.storeAndForwardPollIntervalSecs).toBe(600);
    });

    it('lets an On/Off policy override any persisted pref', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(
          buildConfig({ notifyPolicy: 'On', storeAndForwardPolicy: 'Off' }),
        );
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ notify: false, storeAndForward: 'both' }),
      );

      const eff = await getEffectiveMessaging('mainnet');
      expect(eff.notify).toEqual({ value: true, editable: false });
      expect(eff.storeAndForward).toEqual({
        mode: 'none',
        editable: false,
        visible: true,
      });
    });

    it('ignores a persisted store-and-forward pref when the control is hidden', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(
          buildConfig({
            storeAndForwardPolicy: 'DefaultOff',
            storeAndForwardControl: 'hide',
          }),
        );
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ notify: true, storeAndForward: 'both' }),
      );

      const eff = await getEffectiveMessaging('mainnet');
      expect(eff.notify.value).toBe(true);
      expect(eff.storeAndForward).toEqual({
        mode: 'none',
        editable: false,
        visible: false,
      });
    });

    it('applies the content filter policy over the persisted pref', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ contentFilter: false }),
      );

      const spy = jest.spyOn(
        applicationBuildConfig,
        'loadApplicationBuildConfig',
      );
      spy.mockResolvedValue(buildConfig({ contentFilterPolicy: 'On' }));
      expect((await getEffectiveMessaging('mainnet')).contentFilter).toEqual({
        value: true,
        editable: false,
      });

      spy.mockResolvedValue(buildConfig({ contentFilterPolicy: 'DefaultOn' }));
      expect((await getEffectiveMessaging('mainnet')).contentFilter).toEqual({
        value: false,
        editable: true,
      });

      spy.mockResolvedValue(buildConfig({ contentFilterPolicy: 'Off' }));
      expect((await getEffectiveMessaging('mainnet')).contentFilter).toEqual({
        value: false,
        editable: false,
      });
    });

    it.each([
      // [policy, saved choice, expected value, editable]
      ['On', undefined, true, false],
      ['On', false, true, false],
      ['Off', undefined, false, false],
      ['Off', true, false, false],
      ['DefaultOn', undefined, true, true],
      ['DefaultOn', false, false, true],
      ['DefaultOn', true, true, true],
      ['DefaultOff', undefined, false, true],
      ['DefaultOff', true, true, true],
    ] as const)(
      'applies globalBlockPolicy %s over a saved choice of %s (bingle_ux_rn#213)',
      async (globalBlockPolicy, globalBlock, value, editable) => {
        jest
          .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
          .mockResolvedValue(buildConfig({ globalBlockPolicy }));
        (RNFS.exists as jest.Mock).mockResolvedValue(true);
        (RNFS.readFile as jest.Mock).mockResolvedValue(
          JSON.stringify(globalBlock === undefined ? {} : { globalBlock }),
        );

        expect((await getEffectiveMessaging('mainnet')).globalBlock).toEqual({
          value,
          editable,
        });
      },
    );

    it('ignores a non-boolean saved moderator blocklist choice', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(buildConfig({ globalBlockPolicy: 'DefaultOn' }));
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ globalBlock: 'off' }),
      );

      expect((await getEffectiveMessaging('mainnet')).globalBlock).toEqual({
        value: true,
        editable: true,
      });
    });

    it('ignores junk values in a corrupt prefs file', async () => {
      jest
        .spyOn(applicationBuildConfig, 'loadApplicationBuildConfig')
        .mockResolvedValue(buildConfig({}));
      (RNFS.exists as jest.Mock).mockResolvedValue(true);
      (RNFS.readFile as jest.Mock).mockResolvedValue(
        JSON.stringify({ notify: 'yes', storeAndForward: 'sideways' }),
      );

      const eff = await getEffectiveMessaging('mainnet');
      expect(eff.notify.value).toBe(false);
      expect(eff.storeAndForward.mode).toBe('none');
    });
  });
});
