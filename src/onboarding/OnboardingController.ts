// The app-store onboarding flow (issue bingle_ux_rn#89; design in epic bingle_ux_rn#86), as a state machine the onboarding
// screens render. iOS: Welcome → Choose handle → Setting up → Back up. Android: Welcome → Choose
// handle → Invite code / Purchase / "Free during beta" → Setting up → Back up. Progress is
// saved after each step that reaches the service, so a registration interrupted by a network
// error or a restart resumes on the next launch.
import type {
  AccountRestore,
  KeySync,
  OnboardingAccount,
  OnboardingProgress,
  ProgressStore,
  RegistrationPlatform,
} from './ports';
import { onboardingStep, type OnboardingStep } from './onboardingStep';
import { IntegrityError } from './ports';
import {
  isRegistrarError,
  type PlatformMode,
  type Registrar,
  type RegistrationStatus,
  type UnsignedGroup,
} from './registrar';

export type RegistrarApi = Pick<Registrar, keyof Registrar>;

export type HandleCheck =
  'idle' | 'checking' | 'available' | 'unavailable' | 'invalid' | 'error';

export type InviteError =
  | 'invalid'
  | 'unavailable'
  | 'capReached'
  | 'cancelled'
  | 'purchaseUnavailable';

export type FailureReason =
  // This install (or Apple Account) already registered: restore that account instead.
  | 'alreadyRegistered'
  // The service refused the registration, or the group didn't commit; start again.
  | 'refused';

// Why onboarding went back to its first screen. `unregisteredPhrase`: a store install refused a
// recovery phrase whose account isn't registered on this network (bingle_ux_rn#135).
export type OnboardingNotice = 'unregisteredPhrase';

export type OnboardingState =
  | { readonly screen: 'loading' }
  // This build can't create accounts (no native support yet): restore only.
  | { readonly screen: 'unavailable' }
  | { readonly screen: 'integrityFailure' }
  // A store install with no account: offer restore before anything else.
  | { readonly screen: 'restoreFirst'; readonly notice?: OnboardingNotice }
  | {
      readonly screen: 'welcome';
      readonly platform: 'ios' | 'android';
      readonly mode: PlatformMode;
      readonly notice?: OnboardingNotice;
    }
  | {
      readonly screen: 'restore';
      readonly busy: boolean;
      readonly error: string | null;
      // Sync the restored key through iCloud Keychain (bingle_ux_rn#141); null where there is no choice.
      readonly keySync: boolean | null;
    }
  | {
      readonly screen: 'chooseHandle';
      readonly handle: string;
      readonly check: HandleCheck;
      readonly busy: boolean;
      // `taken`: lost on Continue; `lost`: lost to a race after registering.
      readonly error: 'taken' | 'lost' | null;
      readonly recovering: boolean;
    }
  | {
      readonly screen: 'invite';
      readonly platform: 'ios' | 'android';
      readonly mode: PlatformMode;
      readonly code: string;
      // The store's price for the paywall; null when there is no paywall to show.
      readonly price: string | null;
      readonly paywall: boolean;
      // `capReached`: offered because free registration is full (iOS free mode).
      readonly reason: 'capReached' | null;
      readonly busy: boolean;
      readonly error: InviteError | null;
    }
  | { readonly screen: 'purchasePending' }
  | { readonly screen: 'settingUp' }
  | { readonly screen: 'networkError' }
  | { readonly screen: 'failed'; readonly reason: FailureReason }
  | {
      readonly screen: 'backup';
      readonly words: readonly string[];
      readonly mandatory: boolean;
      // `show` the phrase, then `confirm` a few of its words.
      readonly stage: 'show' | 'confirm';
      readonly confirmIndexes: readonly number[];
      readonly error: boolean;
      // Sync the key through iCloud Keychain (bingle_ux_rn#141); null where there is no choice.
      readonly keySync: boolean | null;
    }
  | { readonly screen: 'done' };

export interface OnboardingDeps {
  readonly registrar: RegistrarApi | null;
  readonly account: OnboardingAccount;
  readonly platform: RegistrationPlatform | null;
  readonly progress: ProgressStore;
  readonly restore: AccountRestore;
  readonly keySync: KeySync;
  // Installed from the App Store or Google Play (not a development build).
  readonly storeInstall: boolean;
  readonly sleep: (ms: number) => Promise<void>;
  readonly random: () => number;
  // The account is registered and backed up (or the backup skipped).
  readonly onFinished: () => void;
  // An existing account was restored from its recovery phrase.
  readonly onRestored: () => void;
}

// How many words of the recovery phrase the backup step asks for.
export const CONFIRM_WORD_COUNT = 3;
// Attempts at a retryable request before showing the network error state.
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;
// How often a submitted registration is polled; the service asks for no more than every few
// seconds.
const POLL_INTERVAL_MS = 3000;

// A handle the service could accept: at most 64 characters and 64 UTF-8 bytes, not blank.
export const plausibleHandle = (handle: string): boolean => {
  const trimmed = handle.trim();
  return (
    trimmed.length > 0 &&
    Array.from(trimmed).length <= 64 &&
    utf8Length(trimmed) <= 64
  );
};

const utf8Length = (text: string): number =>
  Array.from(text).reduce((total, char) => {
    const code = char.codePointAt(0) ?? 0;
    return (
      total + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4)
    );
  }, 0);

// The user kept a synced account key that creating or restoring would have replaced (bingle_ux_rn#179).
const cancelledReplace = (error: unknown): boolean =>
  error instanceof Error && error.name === 'ReplaceCancelled';

// A retryable failure that persisted through every attempt; the flow shows the network error
// state and the user retries.
class Offline extends Error {}

export class OnboardingController {
  readonly #deps: OnboardingDeps;
  #state: OnboardingState = { screen: 'loading' };
  #step: OnboardingStep | null = null;
  readonly #listeners = new Set<() => void>();
  #mode: PlatformMode = 'paid';
  // The registration being made: what has been decided so far.
  #draft: OnboardingProgress | null = null;
  // The step to repeat from the network error state.
  #retry: () => Promise<void> = () => this.start();
  // Where Cancel on the restore screen returns to.
  #beforeRestore: OnboardingState = { screen: 'loading' };
  // Whether the backup and restore screens offer the iCloud Keychain choice (bingle_ux_rn#141).
  #keySyncOffered = false;

  constructor(deps: OnboardingDeps) {
    this.#deps = deps;
  }

  getState = (): OnboardingState => this.#state;

  // The step indicator's position, or null to hide it. Follows the state.
  getStep = (): OnboardingStep | null => this.#step;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  async start(): Promise<void> {
    this.#set({ screen: 'loading' });
    const { account, platform, registrar } = this.#deps;
    this.#keySyncOffered = await this.#deps.keySync.available().catch(error => {
      console.warn('Could not read the key storage:', error);
      return false;
    });
    if (platform === null || registrar === null || !account.available()) {
      this.#set({ screen: 'unavailable' });
      return;
    }
    let progress = await this.#deps.progress.read();
    if (progress?.registered === true) {
      // Registered, but the backup step didn't finish.
      this.#draft = progress;
      await this.#backup();
      return;
    }
    if (progress !== null) {
      const address = await this.#guard(
        () => account.currentAddress(),
        () => this.start(),
      );
      if (address === undefined) {
        return;
      }
      if (address !== progress.address) {
        // Not this network's account (bingle_ux_rn#134), or an account no longer on the device: it can't
        // complete, so start again from Welcome.
        await this.#deps.progress.clear();
        progress = null;
      }
    }
    if (!(await platform.integrityAvailable())) {
      this.#set({ screen: 'integrityFailure' });
      return;
    }
    await this.#guard(
      async () => {
        const config = await this.#retrying(() => registrar.config());
        this.#mode =
          platform.platform === 'ios' ? config.ios_mode : config.android_mode;
      },
      () => this.start(),
    );
    if (this.#state.screen === 'networkError') {
      return;
    }
    if (progress?.registrationId !== undefined) {
      this.#draft = progress;
      await this.#resume();
    } else if (progress !== null) {
      this.#draft = progress;
      this.#chooseHandle(progress.handle, null);
    } else if (this.#deps.storeInstall) {
      const address = await this.#guard(
        () => account.currentAddress(),
        () => this.start(),
      );
      if (address === null) {
        this.#set({ screen: 'restoreFirst' });
      } else if (address !== undefined) {
        this.#welcome();
      }
    } else {
      this.#welcome();
    }
  }

  // Welcome (or restore-first) → Choose handle: creates the account on the device, or reuses one
  // an earlier attempt created.
  async createAccount(): Promise<void> {
    const { account, platform } = this.#deps;
    if (platform === null) {
      return;
    }
    const before = this.#state;
    this.#set({ screen: 'loading' });
    try {
      const address =
        (await account.currentAddress()) ?? (await account.createAccount());
      const beta = this.#mode === 'beta' || (await platform.betaInstall());
      this.#draft = { address, handle: '', beta };
      this.#chooseHandle('', null);
    } catch (error) {
      if (cancelledReplace(error)) {
        // The user kept their synced account key (bingle_ux_rn#179): nothing changed.
        this.#set(before);
        return;
      }
      console.warn('Could not create the account:', error);
      this.#set({ screen: 'failed', reason: 'refused' });
    }
  }

  editHandle(handle: string): void {
    if (this.#state.screen !== 'chooseHandle') {
      return;
    }
    this.#set({
      ...this.#state,
      handle,
      check:
        plausibleHandle(handle) || handle.length === 0 ? 'idle' : 'invalid',
      error: this.#state.error === 'lost' ? 'lost' : null,
    });
  }

  // The live availability check, called by the screen as the user pauses typing.
  async checkHandle(handle: string): Promise<void> {
    const registrar = this.#deps.registrar;
    const address = this.#draft?.address;
    if (
      registrar === null ||
      address === undefined ||
      !plausibleHandle(handle) ||
      !this.#isCurrentHandle(handle)
    ) {
      return;
    }
    this.#updateHandleCheck(handle, 'checking');
    let check: HandleCheck;
    try {
      const result = await registrar.checkHandle(handle.trim(), address);
      check = result.available ? 'available' : 'unavailable';
    } catch (error) {
      check =
        isRegistrarError(error) && error.httpStatus === 400
          ? 'invalid'
          : 'error';
    }
    this.#updateHandleCheck(handle, check);
  }

  // Continue on Choose handle: holds the handle, then moves on (or recovers, after a lost race).
  async submitHandle(): Promise<void> {
    const state = this.#state;
    const registrar = this.#deps.registrar;
    const draft = this.#draft;
    if (
      state.screen !== 'chooseHandle' ||
      registrar === null ||
      draft === null ||
      !plausibleHandle(state.handle)
    ) {
      return;
    }
    const handle = state.handle.trim();
    this.#set({ ...state, busy: true });
    if (state.recovering) {
      await this.#recover(handle);
      return;
    }
    const held = await this.#guard(
      async () => {
        await this.#retrying(() => registrar.holdHandle(handle, draft.address));
        return true;
      },
      async () => {
        this.#chooseHandle(handle, null);
        await this.submitHandle();
      },
      error => {
        if (isRegistrarError(error, 'handleUnavailable')) {
          this.#set({
            ...state,
            busy: false,
            check: 'unavailable',
            error: 'taken',
          });
        } else if (isRegistrarError(error) && error.httpStatus === 400) {
          this.#set({ ...state, busy: false, check: 'invalid', error: null });
        } else {
          return false;
        }
        return true;
      },
    );
    if (held !== true) {
      return;
    }
    await this.#save({ ...draft, handle });
    if (this.#deps.platform?.platform === 'ios') {
      await this.#register();
    } else {
      await this.#showInvite(null, null);
    }
  }

  // Back from Choose handle (not while recovering) or from the invite step.
  back(): void {
    const state = this.#state;
    if (state.screen === 'chooseHandle' && !state.recovering) {
      this.#welcome();
    } else if (state.screen === 'invite' && state.reason === null) {
      this.#chooseHandle(this.#draft?.handle ?? '', null);
    }
  }

  editInvite(code: string): void {
    if (this.#state.screen === 'invite') {
      this.#set({ ...this.#state, code, error: null });
    }
  }

  async submitInvite(): Promise<void> {
    const state = this.#state;
    const registrar = this.#deps.registrar;
    const platform = this.#deps.platform;
    const draft = this.#draft;
    if (
      state.screen !== 'invite' ||
      registrar === null ||
      platform === null ||
      draft === null ||
      state.code.trim().length === 0
    ) {
      return;
    }
    const code = state.code.trim();
    this.#set({ ...state, busy: true, error: null });
    const usable = await this.#guard(
      async () => {
        await this.#retrying(() =>
          registrar.checkInvite(code, platform.platform),
        );
        return true;
      },
      async () => {
        this.#set({ ...state, busy: false });
        await this.submitInvite();
      },
      error => {
        const inviteError = inviteErrorOf(error);
        if (inviteError === null) {
          return false;
        }
        this.#set({ ...state, busy: false, error: inviteError });
        return true;
      },
    );
    if (usable !== true) {
      return;
    }
    await this.#save({ ...draft, inviteCode: code });
    await this.#register();
  }

  // Purchase (Android): the store sheet, then registration once the purchase completes.
  async buy(): Promise<void> {
    const state = this.#state;
    const paywall = this.#deps.platform?.paywall ?? null;
    const draft = this.#draft;
    if (state.screen !== 'invite' || paywall === null || draft === null) {
      return;
    }
    this.#set({ ...state, busy: true, error: null });
    let outcome;
    try {
      outcome = await paywall.purchase(draft.address);
      if (outcome === 'pending') {
        this.#set({ screen: 'purchasePending' });
        outcome = await paywall.awaitPending(draft.address);
      }
    } catch (error) {
      console.warn('The purchase could not be made:', error);
      this.#set({ ...state, busy: false, error: 'purchaseUnavailable' });
      return;
    }
    if (outcome === 'purchased') {
      // Registering with the purchase, so not with an invite code typed before.
      await this.#save({ ...draft, inviteCode: undefined });
      await this.#register();
    } else {
      // Cancelled: back to the paywall, with the handle still held.
      this.#set({ ...state, busy: false, error: 'cancelled' });
    }
  }

  // Retry from the network error state.
  async retry(): Promise<void> {
    await this.#retry();
  }

  // Start again from Choose handle, after a registration that failed.
  async startAgain(): Promise<void> {
    const draft = this.#draft;
    if (draft === null) {
      await this.start();
      return;
    }
    await this.#save({
      address: draft.address,
      handle: draft.handle,
      beta: draft.beta,
    });
    this.#chooseHandle(draft.handle, null);
  }

  openRestore(): void {
    if (this.#state.screen !== 'restore') {
      this.#beforeRestore = this.#state;
      this.#set({
        screen: 'restore',
        busy: false,
        error: null,
        keySync: this.#keySyncOffered ? true : null,
      });
    }
  }

  cancelRestore(): void {
    if (this.#state.screen === 'restore') {
      this.#set(this.#beforeRestore);
    }
  }

  // The iCloud Keychain choice on the backup and restore screens (bingle_ux_rn#141), applied when the step
  // finishes.
  setKeySync(sync: boolean): void {
    const state = this.#state;
    if (
      (state.screen === 'backup' || state.screen === 'restore') &&
      state.keySync !== null
    ) {
      this.#set({ ...state, keySync: sync });
    }
  }

  async restore(phrase: string): Promise<void> {
    const state = this.#state;
    if (state.screen !== 'restore' || phrase.trim().length === 0) {
      return;
    }
    const keySync = state.keySync;
    this.#set({ screen: 'restore', busy: true, error: null, keySync });
    try {
      // A store install only restores accounts that exist: creating one is the explicit "Create
      // an account" path, so a phrase whose account isn't registered here is refused before its
      // key is saved (bingle_ux_rn#135).
      if (
        this.#deps.storeInstall &&
        !(await this.#deps.restore.registered(phrase))
      ) {
        await this.#refuseRestore();
        return;
      }
      await this.#deps.restore.restore(phrase);
    } catch (error) {
      if (cancelledReplace(error)) {
        // The user kept their synced account key (bingle_ux_rn#179): nothing changed.
        this.#set({ screen: 'restore', busy: false, error: null, keySync });
        return;
      }
      this.#set({
        screen: 'restore',
        busy: false,
        error:
          error instanceof Error && error.name === 'InvalidPassphrase'
            ? error.message
            : 'Your account could not be restored. Check your connection and try again.',
        keySync,
      });
      return;
    }
    await this.#applyKeySync(keySync);
    await this.#deps.progress.clear();
    this.#draft = null;
    this.#deps.onRestored();
    // The app leaves onboarding once the restored account is active. One that isn't registered
    // yet (a development build) goes on from Welcome, with the restored account.
    await this.start();
  }

  // Back to the first onboarding screen, with nothing restored and no progress kept, saying why.
  async #refuseRestore(): Promise<void> {
    await this.#deps.progress.clear();
    this.#draft = null;
    await this.start();
    const state = this.#state;
    if (state.screen === 'restoreFirst' || state.screen === 'welcome') {
      this.#set({ ...state, notice: 'unregisteredPhrase' });
    }
  }

  // Back up: from showing the phrase to confirming some of its words.
  confirmWritten(): void {
    if (this.#state.screen === 'backup') {
      this.#set({ ...this.#state, stage: 'confirm', error: false });
    }
  }

  showPhrase(): void {
    if (this.#state.screen === 'backup') {
      this.#set({ ...this.#state, stage: 'show', error: false });
    }
  }

  async confirmBackup(answers: readonly string[]): Promise<void> {
    const state = this.#state;
    if (state.screen !== 'backup') {
      return;
    }
    const matches = state.confirmIndexes.every(
      (index, i) =>
        (answers[i] ?? '').trim().toLowerCase() === state.words[index],
    );
    if (!matches) {
      this.#set({ ...state, error: true });
      return;
    }
    try {
      await this.#deps.keySync.markBackedUp();
    } catch (error) {
      console.warn('Could not record the backup:', error);
    }
    await this.#applyKeySync(state.keySync);
    await this.#finish();
  }

  // Skip is allowed, except for beta registrations. The iCloud Keychain choice still applies.
  async skipBackup(): Promise<void> {
    const state = this.#state;
    if (state.screen === 'backup' && !state.mandatory) {
      await this.#applyKeySync(state.keySync);
      await this.#finish();
    }
  }

  // Records the iCloud Keychain choice. A failure leaves it unrecorded, so the app asks again
  // at the next launch.
  async #applyKeySync(sync: boolean | null): Promise<void> {
    if (sync === null) {
      return;
    }
    try {
      await this.#deps.keySync.choose(sync);
    } catch (error) {
      console.warn('Could not record the iCloud Keychain choice:', error);
    }
  }

  async #register(): Promise<void> {
    const { registrar, platform, account } = this.#deps;
    const draft = this.#draft;
    if (registrar === null || platform === null || draft === null) {
      return;
    }
    this.#set({ screen: 'settingUp' });
    let evidence: object;
    try {
      evidence = await platform.evidence({
        address: draft.address,
        handle: draft.handle,
      });
    } catch (error) {
      console.warn('Registration evidence failed:', error);
      if (error instanceof IntegrityError) {
        this.#set({ screen: 'integrityFailure' });
      } else {
        // The App Store or App Attest service didn't answer.
        this.#retry = () => this.#register();
        this.#set({ screen: 'networkError' });
      }
      return;
    }
    const group = await this.#guard(
      () =>
        this.#retrying(() =>
          registrar.createRegistration({
            address: draft.address,
            handle: draft.handle,
            platform: platform.platform,
            ...(draft.inviteCode === undefined
              ? {}
              : { invite_code: draft.inviteCode }),
            evidence,
          }),
        ),
      () => this.#register(),
      error => this.#registrationRefused(error),
    );
    if (group === undefined) {
      return;
    }
    await this.#save({ ...draft, registrationId: group.registration_id });
    const signed = await this.#sign(() =>
      account.signRegistration(group, draft.handle),
    );
    if (signed === null) {
      return;
    }
    await this.#submit();
  }

  // Where a refused registration request goes.
  async #registrationRefused(error: unknown): Promise<boolean> {
    const platform = this.#deps.platform;
    if (isRegistrarError(error, 'handleUnavailable')) {
      this.#chooseHandle(this.#draft?.handle ?? '', 'taken');
    } else if (isRegistrarError(error, 'capReached')) {
      // iOS free mode: free places are taken, so an invite code is offered. On Android the free
      // invites are full: the paywall (or, in beta, nothing) remains.
      if (
        platform?.platform === 'ios' &&
        this.#draft?.inviteCode === undefined
      ) {
        await this.#showInvite('capReached', null);
      } else {
        await this.#showInvite(null, 'capReached');
      }
    } else if (
      isRegistrarError(error, 'inviteInvalid') ||
      isRegistrarError(error, 'inviteUnavailable')
    ) {
      await this.#showInvite(
        platform?.platform === 'ios' ? 'capReached' : null,
        inviteErrorOf(error),
      );
    } else if (isRegistrarError(error, 'alreadyClaimed')) {
      this.#set({ screen: 'failed', reason: 'alreadyRegistered' });
    } else {
      console.warn('Registration refused:', error);
      this.#set({ screen: 'failed', reason: 'refused' });
    }
    return true;
  }

  async #sign(sign: () => Promise<string[]>): Promise<string[] | null> {
    const draft = this.#draft;
    if (draft === null) {
      return null;
    }
    let signed: string[];
    try {
      signed = await sign();
    } catch (error) {
      // The group didn't match what the client expects: nothing was signed.
      console.warn('The registration group was not signed:', error);
      this.#set({ screen: 'failed', reason: 'refused' });
      return null;
    }
    await this.#save({ ...draft, signedTransactions: signed });
    return signed;
  }

  // Sends the signed transactions and follows the registration to its outcome.
  async #submit(): Promise<void> {
    const registrar = this.#deps.registrar;
    const draft = this.#draft;
    const id = draft?.registrationId;
    const signed = draft?.signedTransactions;
    if (
      registrar === null ||
      draft === null ||
      id === undefined ||
      signed === undefined
    ) {
      return;
    }
    this.#set({ screen: 'settingUp' });
    const recovering = draft.recovering === true;
    const status = await this.#guard(
      () =>
        this.#retrying(() =>
          recovering
            ? registrar.submitRecovery(id, signed)
            : registrar.submitRegistration(id, signed),
        ),
      () => this.#resume(),
      async error => {
        if (isRegistrarError(error, 'chainUnavailable')) {
          // The outcome is unknown: follow the status instead.
          await this.#resume();
        } else if (
          isRegistrarError(error, 'registrationClosed') ||
          isRegistrarError(error, 'submissionRejected')
        ) {
          await this.#groupClosed();
        } else {
          return false;
        }
        return true;
      },
    );
    if (status !== undefined) {
      await this.#follow(status);
    }
  }

  // After a restart or a network error: picks the registration up from its status.
  async #resume(): Promise<void> {
    const registrar = this.#deps.registrar;
    const id = this.#draft?.registrationId;
    if (registrar === null || id === undefined) {
      return;
    }
    this.#set({ screen: 'settingUp' });
    const status = await this.#guard(
      () => this.#retrying(() => registrar.getRegistration(id)),
      () => this.#resume(),
      async error => {
        if (isRegistrarError(error) && error.httpStatus === 404) {
          await this.#groupClosed();
          return true;
        }
        return false;
      },
    );
    if (status !== undefined) {
      await this.#follow(status);
    }
  }

  async #follow(first: RegistrationStatus): Promise<void> {
    const registrar = this.#deps.registrar;
    let status = first;
    while (status.status === 'submitted' && registrar !== null) {
      this.#set({ screen: 'settingUp' });
      await this.#deps.sleep(POLL_INTERVAL_MS);
      const id = status.registration_id;
      const next = await this.#guard(
        () => this.#retrying(() => registrar.getRegistration(id)),
        () => this.#resume(),
      );
      if (next === undefined) {
        return;
      }
      status = next;
    }
    const draft = this.#draft;
    if (draft === null) {
      return;
    }
    switch (status.status) {
      case 'registered':
        if (draft.recovering === true) {
          await this.#deps.account.completeRecovery();
        }
        await this.#save({
          address: draft.address,
          handle: draft.handle,
          beta: draft.beta,
          registered: true,
        });
        await this.#backup();
        return;
      case 'handle_lost':
        // Choose another handle; the account moves to a fresh address at no cost.
        await this.#save({
          ...draft,
          signedTransactions: undefined,
          recovering: true,
        });
        this.#chooseHandle('', 'lost');
        return;
      case 'built':
        if (draft.signedTransactions !== undefined) {
          await this.#submit();
        } else if (draft.recovering === true) {
          this.#chooseHandle(draft.handle, 'lost');
        } else {
          await this.#register();
        }
        return;
      case 'failed':
        await this.#groupClosed();
        return;
      case 'submitted':
        return;
    }
  }

  // The group can no longer commit. A recovery returns to the lost handle on the old address;
  // a registration starts again.
  async #groupClosed(): Promise<void> {
    const draft = this.#draft;
    if (draft === null) {
      return;
    }
    if (draft.recovering === true) {
      await this.#save({ ...draft, signedTransactions: undefined });
      this.#chooseHandle('', 'lost');
    } else {
      await this.#save({
        address: draft.address,
        handle: draft.handle,
        beta: draft.beta,
        inviteCode: draft.inviteCode,
      });
      this.#set({ screen: 'failed', reason: 'refused' });
    }
  }

  // Handle clash recovery: the lost registration moves to a fresh account with the new handle.
  async #recover(handle: string): Promise<void> {
    const { registrar, account } = this.#deps;
    const draft = this.#draft;
    const id = draft?.registrationId;
    if (registrar === null || draft === null || id === undefined) {
      return;
    }
    let newAddress: string;
    try {
      newAddress = await account.beginRecovery();
    } catch (error) {
      console.warn('Could not create the recovery account:', error);
      this.#set({ screen: 'failed', reason: 'refused' });
      return;
    }
    const group = await this.#guard<UnsignedGroup>(
      () =>
        this.#retrying(() => registrar.createRecovery(id, handle, newAddress)),
      async () => {
        this.#chooseHandle(handle, 'lost');
        await this.submitHandle();
      },
      error => {
        if (isRegistrarError(error, 'handleUnavailable')) {
          this.#set({
            screen: 'chooseHandle',
            handle,
            check: 'unavailable',
            busy: false,
            error: 'taken',
            recovering: true,
          });
        } else if (isRegistrarError(error) && error.httpStatus === 400) {
          this.#set({
            screen: 'chooseHandle',
            handle,
            check: 'invalid',
            busy: false,
            error: 'lost',
            recovering: true,
          });
        } else {
          console.warn('Recovery refused:', error);
          this.#set({ screen: 'failed', reason: 'refused' });
        }
        return true;
      },
    );
    if (group === undefined) {
      return;
    }
    await this.#save({ ...draft, handle, recovering: true });
    const signed = await this.#sign(() => account.signRecovery(group, handle));
    if (signed === null) {
      return;
    }
    await this.#submit();
  }

  async #showInvite(
    reason: 'capReached' | null,
    error: InviteError | null,
  ): Promise<void> {
    const platform = this.#deps.platform;
    if (platform === null) {
      return;
    }
    // Android shows the paywall in paid mode; iOS never does (the app's price is paid at
    // download), and neither does beta mode.
    const paywall =
      platform.platform === 'android' &&
      this.#mode === 'paid' &&
      platform.paywall !== null;
    let price: string | null = null;
    if (paywall && platform.paywall !== null) {
      try {
        price = await platform.paywall.price();
      } catch (priceError) {
        console.warn('The store price is unavailable:', priceError);
      }
    }
    let code = this.#draft?.inviteCode ?? '';
    if (code.length === 0) {
      try {
        code = (await platform.referrerInvite()) ?? '';
      } catch {
        code = '';
      }
    }
    this.#set({
      screen: 'invite',
      platform: platform.platform,
      mode: this.#mode,
      code,
      price,
      paywall,
      reason,
      busy: false,
      error,
    });
  }

  async #backup(): Promise<void> {
    const draft = this.#draft;
    if (draft === null) {
      return;
    }
    let phrase: string;
    try {
      phrase = await this.#deps.account.recoveryPhrase();
    } catch (error) {
      console.warn('The recovery phrase is unavailable:', error);
      this.#set({ screen: 'networkError' });
      this.#retry = () => this.#backup();
      return;
    }
    const words = phrase.trim().toLowerCase().split(/\s+/);
    this.#set({
      screen: 'backup',
      words,
      mandatory: draft.beta,
      stage: 'show',
      confirmIndexes: this.#pickIndexes(words.length),
      error: false,
      keySync: this.#keySyncOffered ? true : null,
    });
  }

  #pickIndexes(count: number): number[] {
    const picked = new Set<number>();
    const wanted = Math.min(CONFIRM_WORD_COUNT, count);
    while (picked.size < wanted) {
      picked.add(Math.floor(this.#deps.random() * count) % count);
    }
    return [...picked].sort((a, b) => a - b);
  }

  async #finish(): Promise<void> {
    await this.#deps.progress.clear();
    this.#draft = null;
    this.#set({ screen: 'done' });
    this.#deps.onFinished();
  }

  #welcome(): void {
    const platform = this.#deps.platform;
    if (platform !== null) {
      this.#set({
        screen: 'welcome',
        platform: platform.platform,
        mode: this.#mode,
      });
    }
  }

  #chooseHandle(handle: string, error: 'taken' | 'lost' | null): void {
    this.#set({
      screen: 'chooseHandle',
      handle,
      check: error === 'taken' ? 'unavailable' : 'idle',
      busy: false,
      error,
      recovering: this.#draft?.recovering === true,
    });
  }

  #isCurrentHandle(handle: string): boolean {
    return (
      this.#state.screen === 'chooseHandle' && this.#state.handle === handle
    );
  }

  #updateHandleCheck(handle: string, check: HandleCheck): void {
    if (
      this.#state.screen === 'chooseHandle' &&
      this.#isCurrentHandle(handle)
    ) {
      this.#set({ ...this.#state, check });
    }
  }

  async #save(progress: OnboardingProgress): Promise<void> {
    this.#draft = progress;
    await this.#deps.progress.write(progress);
  }

  // Repeats a request while it fails with a retryable error, then gives up with Offline.
  async #retrying<T>(request: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await request();
      } catch (error) {
        if (!(isRegistrarError(error) && error.retryable)) {
          throw error;
        }
        if (attempt >= ATTEMPTS) {
          throw new Offline(error.message);
        }
        await this.#deps.sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }

  // Runs a step. If it fails offline the network error state is shown, with `retry` to repeat it;
  // any other failure goes to `refused`, which returns true when it handled the error. Returns
  // the step's result, or undefined when it didn't complete.
  async #guard<T>(
    step: () => Promise<T>,
    retry: () => Promise<void>,
    refused?: (error: unknown) => boolean | Promise<boolean>,
  ): Promise<T | undefined> {
    try {
      return await step();
    } catch (error) {
      if (
        !(error instanceof Offline) &&
        refused !== undefined &&
        (await refused(error))
      ) {
        return undefined;
      }
      if (!(error instanceof Offline)) {
        console.warn('Onboarding step failed:', error);
      }
      this.#retry = retry;
      this.#set({ screen: 'networkError' });
      return undefined;
    }
  }

  #set(state: OnboardingState): void {
    this.#state = state;
    this.#step = onboardingStep(
      state.screen,
      this.#deps.platform?.platform ?? null,
      this.#step,
    );
    this.#listeners.forEach(listener => listener());
  }
}

const inviteErrorOf = (error: unknown): InviteError | null => {
  if (isRegistrarError(error, 'inviteInvalid')) {
    return 'invalid';
  }
  if (isRegistrarError(error, 'inviteUnavailable')) {
    return 'unavailable';
  }
  if (isRegistrarError(error, 'capReached')) {
    return 'capReached';
  }
  if (isRegistrarError(error) && error.httpStatus === 400) {
    return 'invalid';
  }
  return null;
};
