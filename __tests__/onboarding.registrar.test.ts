import { Registrar, RegistrarError } from '../src/onboarding/registrar';

const respond = (status: number, body: unknown) =>
  jest.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) {
        throw new SyntaxError('no body');
      }
      return body;
    },
  })) as unknown as jest.Mock & typeof fetch;

describe('Registrar', () => {
  it('reads the onboarding modes from GET /config', async () => {
    const fetchImpl = respond(200, { ios_mode: 'free', android_mode: 'beta' });
    const registrar = new Registrar('https://api.example/staging/', fetchImpl);
    await expect(registrar.config()).resolves.toEqual({
      ios_mode: 'free',
      android_mode: 'beta',
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.example/staging/config',
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        body: undefined,
      },
    );
  });

  it('checks a handle with the address, escaping both', async () => {
    const fetchImpl = respond(200, {
      handle: 'a b',
      normalised: 'ab',
      available: true,
    });
    await new Registrar('https://api.example/staging', fetchImpl).checkHandle(
      'a b',
      'ADDR',
    );
    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://api.example/staging/handles/a%20b?address=ADDR',
    );
  });

  it('posts the registration and the signed transactions as JSON', async () => {
    const fetchImpl = respond(201, {
      registration_id: 'id',
      transactions: [],
      sign_indexes: [],
    });
    const registrar = new Registrar('https://api.example/staging', fetchImpl);
    await registrar.createRegistration({
      address: 'ADDR',
      handle: 'fred',
      platform: 'ios',
      evidence: { app_transaction: 'jws' },
    });
    await registrar.submitRegistration('id', ['s1']);
    await registrar.createRecovery('id', 'fred2', 'NEW');
    await registrar.submitRecovery('id', ['r1']);
    const calls = fetchImpl.mock.calls.map(([url, init]) => [
      url,
      init.method,
      JSON.parse(init.body),
    ]);
    expect(calls).toEqual([
      [
        'https://api.example/staging/registrations',
        'POST',
        {
          address: 'ADDR',
          handle: 'fred',
          platform: 'ios',
          evidence: { app_transaction: 'jws' },
        },
      ],
      [
        'https://api.example/staging/registrations/id/signatures',
        'POST',
        { signed_transactions: ['s1'] },
      ],
      [
        'https://api.example/staging/registrations/id/recover',
        'POST',
        { handle: 'fred2', new_address: 'NEW' },
      ],
      [
        'https://api.example/staging/registrations/id/recover/signatures',
        'POST',
        { signed_transactions: ['r1'] },
      ],
    ]);
  });

  it("raises the service's error code and retryable flag", async () => {
    const registrar = new Registrar(
      'https://api.example/staging',
      respond(409, {
        error: { code: 'capReached', message: 'full', retryable: false },
      }),
    );
    await expect(registrar.config()).rejects.toMatchObject({
      name: 'RegistrarError',
      code: 'capReached',
      retryable: false,
      httpStatus: 409,
    });
  });

  it('treats a gateway error with no error model as retryable', async () => {
    const registrar = new Registrar(
      'https://api.example/staging',
      respond(502, undefined),
    );
    await expect(registrar.config()).rejects.toMatchObject({
      code: 'http502',
      retryable: true,
    });
  });

  it('reports an unreachable service as a retryable network error', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const error = await new Registrar('https://x', fetchImpl)
      .config()
      .catch(e => e);
    expect(error).toBeInstanceOf(RegistrarError);
    expect(error).toMatchObject({
      code: 'network',
      retryable: true,
      httpStatus: null,
    });
  });
});
