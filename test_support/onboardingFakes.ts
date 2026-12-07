// Fakes for the onboarding flow's service, keys, store and storage (issue bingle_ux_rn#89), shared by the
// controller and screen tests.
import {
  OnboardingController,
  type OnboardingDeps,
  type RegistrarApi,
} from '../src/onboarding/OnboardingController';
import type {
  OnboardingAccount,
  OnboardingProgress,
  Paywall,
  ProgressStore,
  RegistrationPlatform,
} from '../src/onboarding/ports';
import {
  RegistrarError,
  type PlatformMode,
  type RegistrationStatus,
  type UnsignedGroup,
} from '../src/onboarding/registrar';

export const ADDRESS = 'A'.repeat(58);
export const NEW_ADDRESS = 'B'.repeat(58);
export const REGISTRATION_ID = '6f1c2a7e-0000-4000-8000-000000000001';
export const PHRASE = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(
  ' ',
);

export const group = (id = REGISTRATION_ID): UnsignedGroup => ({
  registration_id: id,
  transactions: ['t0', 't1', 't2', 't3', 't4', 't5', 't6'],
  sign_indexes: [1, 3, 4, 5],
});

export const status = (
  value: RegistrationStatus['status'],
): RegistrationStatus => ({ registration_id: REGISTRATION_ID, status: value });

export const serviceError = (
  code: string,
  httpStatus: number,
  retryable = false,
): RegistrarError => new RegistrarError(code, code, retryable, httpStatus);

export const offline = (): RegistrarError =>
  new RegistrarError('network', 'offline', true, null);

export const fakeRegistrar = (
  modes: { ios?: PlatformMode; android?: PlatformMode } = {},
) => ({
  config: jest.fn(async () => ({
    ios_mode: modes.ios ?? 'paid',
    android_mode: modes.android ?? 'paid',
  })),
  checkHandle: jest.fn(async (handle: string) => ({
    handle,
    normalised: handle.toLowerCase(),
    available: true,
  })),
  holdHandle: jest.fn(async () => ({ normalised: 'fred', expires_at: 0 })),
  checkInvite: jest.fn(async () => ({ usable: true })),
  createRegistration: jest.fn(async () => group()),
  getRegistration: jest.fn(async () => status('registered')),
  submitRegistration: jest.fn(async () => status('registered')),
  createRecovery: jest.fn(async () => group()),
  submitRecovery: jest.fn(async () => status('registered')),
});

export const fakeAccount = (address: string | null = null) => {
  let current = address;
  return {
    available: jest.fn(() => true),
    currentAddress: jest.fn(async () => current),
    createAccount: jest.fn(async () => {
      current = ADDRESS;
      return ADDRESS;
    }),
    signRegistration: jest.fn(async (g: UnsignedGroup, _handle: string) =>
      g.sign_indexes.map(i => `signed-${i}`),
    ),
    beginRecovery: jest.fn(async () => NEW_ADDRESS),
    signRecovery: jest.fn(async (g: UnsignedGroup, _handle: string) =>
      g.sign_indexes.map(i => `recovery-signed-${i}`),
    ),
    completeRecovery: jest.fn(async () => {
      current = NEW_ADDRESS;
    }),
    recoveryPhrase: jest.fn(async () => PHRASE),
  } satisfies OnboardingAccount;
};

export const fakePaywall = (price: string | null = '£4.99') =>
  ({
    price: jest.fn(async () => price),
    purchase: jest.fn(async () => 'purchased' as const),
    awaitPending: jest.fn(async () => 'purchased' as const),
  }) satisfies Paywall;

export const fakePlatform = (
  platform: 'ios' | 'android',
  options: { integrity?: boolean; beta?: boolean; referrer?: string } = {},
) =>
  ({
    platform,
    integrityAvailable: jest.fn(async () => options.integrity ?? true),
    betaInstall: jest.fn(async () => options.beta ?? false),
    evidence: jest.fn(async () => ({ evidence: platform })),
    referrerInvite: jest.fn(async () => options.referrer ?? null),
    paywall: platform === 'android' ? fakePaywall() : null,
  }) satisfies RegistrationPlatform;

export const memoryProgress = (initial: OnboardingProgress | null = null) => {
  let saved = initial;
  return {
    read: jest.fn(async () => saved),
    write: jest.fn(async (progress: OnboardingProgress) => {
      saved = JSON.parse(JSON.stringify(progress));
    }),
    clear: jest.fn(async () => {
      saved = null;
    }),
    get saved() {
      return saved;
    },
  } satisfies ProgressStore & { saved: OnboardingProgress | null };
};

export type Fakes = ReturnType<typeof makeFakes>;

export const makeFakes = (
  options: {
    platform?: 'ios' | 'android';
    modes?: { ios?: PlatformMode; android?: PlatformMode };
    integrity?: boolean;
    beta?: boolean;
    referrer?: string;
    address?: string | null;
    progress?: OnboardingProgress | null;
    storeInstall?: boolean;
    keySync?: boolean;
  } = {},
) => ({
  registrar: fakeRegistrar(options.modes),
  account: fakeAccount(options.address ?? null),
  platform: fakePlatform(options.platform ?? 'ios', options),
  progress: memoryProgress(options.progress ?? null),
  restore: {
    // Whether the phrase's account is registered on this network (bingle_ux_rn#135).
    registered: jest.fn(async (_phrase: string) => true),
    restore: jest.fn(async () => undefined),
  },
  // The iCloud Keychain choice (bingle_ux_rn#141); offered unless `keySync` is false.
  keySync: {
    available: jest.fn(async () => options.keySync ?? true),
    choose: jest.fn(async (_sync: boolean) => undefined),
    markBackedUp: jest.fn(async () => undefined),
  },
  storeInstall: options.storeInstall ?? false,
  sleep: jest.fn(async () => undefined),
  // Picks words 1, 2 and 3 (indexes 0, 1, 2) in turn.
  random: (() => {
    let n = 0;
    return () => (n++ % 25) / 25;
  })(),
  onFinished: jest.fn(),
  onRestored: jest.fn(),
});

export const makeController = (
  fakes: Fakes,
  overrides: Partial<OnboardingDeps> = {},
): OnboardingController =>
  new OnboardingController({
    ...fakes,
    registrar: fakes.registrar as RegistrarApi,
    ...overrides,
  });
