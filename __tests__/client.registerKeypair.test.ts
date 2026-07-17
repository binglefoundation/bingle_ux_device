describe('client registerKeypair', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client, HandleTakenError } = require('../src/api/client');
    return { client, BingleJsi, HandleTakenError };
  };

  it('rethrows a duplicate-handle rejection as a stable HandleTakenError', async () => {
    const { client, BingleJsi, HandleTakenError } = loadClient();
    BingleJsi.registerKeypair.mockRejectedValueOnce(
      new Error('Handle already in use'),
    );

    await expect(client.registerKeypair('alice')).rejects.toBeInstanceOf(
      HandleTakenError,
    );
  });

  it('rethrows as NoBlockchain when the blockchain is unavailable', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.registerKeypair.mockRejectedValueOnce(new Error('NoBlockchain'));

    await expect(client.registerKeypair('alice')).rejects.toThrow(
      'NoBlockchain',
    );
  });

  it('passes other errors through unchanged', async () => {
    const { client, BingleJsi, HandleTakenError } = loadClient();
    BingleJsi.registerKeypair.mockRejectedValue(new Error('boom'));

    await expect(client.registerKeypair('alice')).rejects.toThrow('boom');
    await expect(client.registerKeypair('alice')).rejects.not.toBeInstanceOf(
      HandleTakenError,
    );
  });
});
