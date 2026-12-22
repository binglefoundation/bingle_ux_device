// Passphrase import (issue bingle_ux_rn#3).

describe('client importKeypair', () => {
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

    await expect(client.importKeypair('too few words')).rejects.toBeInstanceOf(
      InvalidPassphraseError,
    );
    expect(BingleJsi.importKeypair).not.toHaveBeenCalled();
  });

  it('normalises whitespace/case and forwards 25 words to the backend', async () => {
    const { client, BingleJsi } = loadClient();

    // Upper-cased, padded, and with irregular inner whitespace (spaces, tab,
    // newline) — all of which should collapse to the canonical form.
    const messy = `  ${words25
      .toUpperCase()
      .replace('WORD1 WORD2', 'WORD1  \t\nWORD2')}  `;
    await client.importKeypair(messy);

    expect(BingleJsi.importKeypair).toHaveBeenCalledTimes(1);
    expect(BingleJsi.importKeypair).toHaveBeenCalledWith(words25);
  });

  it("maps the core's invalid passphrase rejection to InvalidPassphraseError", async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();
    BingleJsi.importKeypair.mockRejectedValueOnce(
      new Error(
        'InternalError(reason: "invalid passphrase: expected a 25-word Algorand mnemonic")',
      ),
    );

    await expect(client.importKeypair(words25)).rejects.toBeInstanceOf(
      InvalidPassphraseError,
    );
  });

  // Issue #86: a correct phrase must not be reported as wrong.
  it('passes on any other failure without calling the phrase invalid', async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();
    const failure = new Error(
      'InternalError(reason: "couldn\'t store the imported key: keychain unavailable")',
    );
    BingleJsi.importKeypair.mockRejectedValueOnce(failure);

    const result = client.importKeypair(words25);

    await expect(result).rejects.toBe(failure);
    await expect(result).rejects.not.toBeInstanceOf(InvalidPassphraseError);
  });

  it('rethrows as NoBlockchain when the blockchain is unavailable', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.importKeypair.mockRejectedValueOnce(new Error('NoBlockchain'));

    await expect(client.importKeypair(words25)).rejects.toThrow('NoBlockchain');
  });
});
