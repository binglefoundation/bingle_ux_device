// Checking a recovery phrase's account before restoring it (#135).

describe('client inspectPassphrase', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client, InvalidPassphraseError } = require('../src/api/client');
    return { client, BingleJsi, InvalidPassphraseError };
  };

  const words25 = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(
    ' ',
  );

  it('rejects a passphrase that is not 25 words without calling the backend', async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();

    await expect(
      client.inspectPassphrase('too few words'),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);
    expect(BingleJsi.inspectPassphrase).not.toHaveBeenCalled();
  });

  it('normalises the phrase and reports the account status and address, importing nothing', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.inspectPassphrase.mockResolvedValueOnce({
      status: 'UNFUNDED',
      id: 'OTHER_ID',
      handle: null,
      required_algo: 1.5,
      stale: false,
    });

    const result = await client.inspectPassphrase(
      `  ${words25.toUpperCase()} `,
    );

    expect(BingleJsi.inspectPassphrase).toHaveBeenCalledWith(words25);
    expect(result).toEqual({ status: 'UNFUNDED', address: 'OTHER_ID' });
    expect(BingleJsi.importKeypair).not.toHaveBeenCalled();
  });

  it('reports a registered account as ACTIVE', async () => {
    const { client } = loadClient();

    await expect(client.inspectPassphrase(words25)).resolves.toEqual({
      status: 'ACTIVE',
      address: 'MOCK_ALGO_ID',
    });
  });

  it("maps the core's invalid-passphrase rejection to InvalidPassphraseError", async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();
    BingleJsi.inspectPassphrase.mockRejectedValueOnce(
      new Error(
        'InternalError: invalid passphrase: expected a 25-word Algorand mnemonic',
      ),
    );

    await expect(client.inspectPassphrase(words25)).rejects.toBeInstanceOf(
      InvalidPassphraseError,
    );
  });

  it('rethrows as NoBlockchain when the blockchain is unavailable', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.inspectPassphrase.mockRejectedValueOnce(
      new Error('NoBlockchain'),
    );

    await expect(client.inspectPassphrase(words25)).rejects.toThrow(
      'NoBlockchain',
    );
  });

  it('passes on any other failure rather than calling the phrase invalid', async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();
    BingleJsi.inspectPassphrase.mockRejectedValueOnce(
      new Error('InternalError: node returned 500'),
    );

    const failure = client.inspectPassphrase(words25);
    await expect(failure).rejects.toThrow('node returned 500');
    await expect(failure).rejects.not.toBeInstanceOf(InvalidPassphraseError);
  });

  it('fails closed on a core without inspectPassphrase', async () => {
    const { client, BingleJsi } = loadClient();
    const original = BingleJsi.inspectPassphrase;
    delete BingleJsi.inspectPassphrase;
    try {
      await expect(client.inspectPassphrase(words25)).rejects.toThrow(
        'inspectPassphrase is not available',
      );
    } finally {
      BingleJsi.inspectPassphrase = original;
    }
  });
});
