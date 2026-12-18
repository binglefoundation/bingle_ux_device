// Self-service blocking helpers (issue bingle_ux_rn#34): the build policy and the
// confirm-then-block flow. See src/api/blocking.ts.
import { Alert, AlertButton } from 'react-native';
import * as buildConfigModule from '../src/api/applicationBuildConfig';
import { ApplicationBuildConfig } from '../src/api/applicationBuildConfig';
import { client } from '../src/api/client';
import { confirmAndBlock, isLocalBlockEnabled } from '../src/api/blocking';

const config = (localBlockPolicy: ApplicationBuildConfig['localBlockPolicy']) =>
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
      localBlockPolicy,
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
    });

const pressAlertButton = (text: string) => {
  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as AlertButton[];
  const button = buttons.find(b => b.text === text);
  if (!button?.onPress) {
    throw new Error(`No "${text}" button`);
  }
  button.onPress();
};

describe('blocking', () => {
  afterEach(() => jest.restoreAllMocks());

  it('is enabled by an on policy and disabled by an off one', async () => {
    config('On');
    await expect(isLocalBlockEnabled()).resolves.toBe(true);
    config('DefaultOn');
    await expect(isLocalBlockEnabled()).resolves.toBe(true);
    config('Off');
    await expect(isLocalBlockEnabled()).resolves.toBe(false);
    config('DefaultOff');
    await expect(isLocalBlockEnabled()).resolves.toBe(false);
  });

  it('blocks only after the user confirms', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.spyOn(client, 'blockUser').mockResolvedValue(undefined);

    const result = confirmAndBlock('bob', 'BOB_ADDR');
    expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Block bob?');
    expect(client.blockUser).not.toHaveBeenCalled();

    pressAlertButton('Block');

    await expect(result).resolves.toBe(true);
    expect(client.blockUser).toHaveBeenCalledWith('bob', 'BOB_ADDR');
  });

  it('does nothing when cancelled', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.spyOn(client, 'blockUser').mockResolvedValue(undefined);

    const result = confirmAndBlock('bob', 'BOB_ADDR');
    pressAlertButton('Cancel');

    await expect(result).resolves.toBe(false);
    expect(client.blockUser).not.toHaveBeenCalled();
  });
});
