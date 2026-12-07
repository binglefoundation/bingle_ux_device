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

  it('maps a backend rejection to InvalidPassphraseError', async () => {
    const { client, BingleJsi, InvalidPassphraseError } = loadClient();
    BingleJsi.importKeypair.mockRejectedValueOnce(new Error('bad mnemonic'));

    await expect(client.importKeypair(words25)).rejects.toBeInstanceOf(
      InvalidPassphraseError,
    );
  });

  it('rethrows as NoBlockchain when the blockchain is unavailable', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.importKeypair.mockRejectedValueOnce(new Error('NoBlockchain'));

    await expect(client.importKeypair(words25)).rejects.toThrow('NoBlockchain');
  });
});
