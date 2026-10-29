// Client for the registration service (registration_service, its docs/openapi.yaml) that onboarding
// (issue #89) registers app-store users through. Error codes are the service's stable `code`s; a
// request that never reached the service is `network`, and retryable.

export type Platform = 'ios' | 'android';

// The onboarding mode for one platform (`GET /config`). The free cap is never sent.
export type PlatformMode = 'beta' | 'paid' | 'free';

export interface RegistrarConfig {
  readonly ios_mode: PlatformMode;
  readonly android_mode: PlatformMode;
}

export interface HandleAvailability {
  readonly handle: string;
  readonly normalised: string;
  readonly available: boolean;
}

export interface UnsignedGroup {
  readonly registration_id: string;
  // Base64 msgpack, unsigned, in group order.
  readonly transactions: readonly string[];
  readonly sign_indexes: readonly number[];
}

export type RegistrationState =
  'built' | 'submitted' | 'registered' | 'handle_lost' | 'failed';

export interface RegistrationStatus {
  readonly registration_id: string;
  readonly status: RegistrationState;
}

export interface RegistrationRequest {
  readonly address: string;
  readonly handle: string;
  readonly platform: Platform;
  readonly invite_code?: string;
  readonly evidence: object;
}

export class RegistrarError extends Error {
  // The service's error code, or `network` when the request didn't get an answer.
  readonly code: string;
  readonly retryable: boolean;
  readonly httpStatus: number | null;

  constructor(
    code: string,
    message: string,
    retryable: boolean,
    httpStatus: number | null,
  ) {
    super(message);
    this.name = 'RegistrarError';
    this.code = code;
    this.retryable = retryable;
    this.httpStatus = httpStatus;
  }
}

export const isRegistrarError = (
  error: unknown,
  code?: string,
): error is RegistrarError =>
  error instanceof RegistrarError &&
  (code === undefined || error.code === code);

type Fetch = typeof fetch;

export class Registrar {
  readonly #baseUrl: string;
  readonly #fetch: Fetch;

  constructor(baseUrl: string, fetchImpl: Fetch) {
    this.#baseUrl = baseUrl.replace(/\/+$/, '');
    this.#fetch = fetchImpl;
  }

  config(): Promise<RegistrarConfig> {
    return this.#request('GET', '/config');
  }

  checkHandle(handle: string, address: string): Promise<HandleAvailability> {
    return this.#request(
      'GET',
      `/handles/${encodeURIComponent(handle)}?address=${encodeURIComponent(address)}`,
    );
  }

  holdHandle(handle: string, address: string): Promise<unknown> {
    return this.#request(
      'POST',
      `/handles/${encodeURIComponent(handle)}/hold`,
      {
        address,
      },
    );
  }

  checkInvite(code: string, platform: Platform): Promise<unknown> {
    return this.#request('POST', '/invites/check', { code, platform });
  }

  createRegistration(request: RegistrationRequest): Promise<UnsignedGroup> {
    return this.#request('POST', '/registrations', request);
  }

  getRegistration(registrationId: string): Promise<RegistrationStatus> {
    return this.#request(
      'GET',
      `/registrations/${encodeURIComponent(registrationId)}`,
    );
  }

  submitRegistration(
    registrationId: string,
    signedTransactions: readonly string[],
  ): Promise<RegistrationStatus> {
    return this.#request(
      'POST',
      `/registrations/${encodeURIComponent(registrationId)}/signatures`,
      { signed_transactions: signedTransactions },
    );
  }

  createRecovery(
    registrationId: string,
    handle: string,
    newAddress: string,
  ): Promise<UnsignedGroup> {
    return this.#request(
      'POST',
      `/registrations/${encodeURIComponent(registrationId)}/recover`,
      { handle, new_address: newAddress },
    );
  }

  submitRecovery(
    registrationId: string,
    signedTransactions: readonly string[],
  ): Promise<RegistrationStatus> {
    return this.#request(
      'POST',
      `/registrations/${encodeURIComponent(registrationId)}/recover/signatures`,
      { signed_transactions: signedTransactions },
    );
  }

  async #request<T>(method: string, path: string, body?: object): Promise<T> {
    let response: Response;
    try {
      response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method,
        headers:
          body === undefined
            ? { Accept: 'application/json' }
            : {
                Accept: 'application/json',
                'Content-Type': 'application/json',
              },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new RegistrarError('network', String(error), true, null);
    }
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      // An empty or non-JSON body is handled below.
    }
    if (response.ok) {
      if (parsed === null) {
        throw new RegistrarError(
          'badResponse',
          `Empty response from ${method} ${path}`,
          true,
          response.status,
        );
      }
      return parsed as T;
    }
    const serviceError =
      typeof parsed === 'object' && parsed !== null
        ? (
            parsed as {
              error?: {
                code?: unknown;
                message?: unknown;
                retryable?: unknown;
              };
            }
          ).error
        : undefined;
    // A gateway error with no error model (a 5xx from the edge) is worth retrying.
    throw new RegistrarError(
      typeof serviceError?.code === 'string'
        ? serviceError.code
        : `http${response.status}`,
      typeof serviceError?.message === 'string'
        ? serviceError.message
        : `${method} ${path} failed with ${response.status}`,
      typeof serviceError?.retryable === 'boolean'
        ? serviceError.retryable
        : response.status >= 500,
      response.status,
    );
  }
}
