describe('client handleLookupPartial', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, BingleJsi };
  };

  it('maps the canonical handle from a partial match', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.handleLookupPartial.mockResolvedValue({
      id: 'ALGO_ID',
      canonical_handle: 'Alice_Smith',
    });

    const result = await client.handleLookupPartial('ali');

    expect(BingleJsi.handleLookupPartial).toHaveBeenCalledWith('ali');
    expect(result).toEqual({ id: 'ALGO_ID', canonicalHandle: 'Alice_Smith' });
  });

  it('returns null when no handle matches (NotFound)', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.handleLookupPartial.mockRejectedValue(
      new Error("No handle matching 'zzz' found"),
    );

    const result = await client.handleLookupPartial('zzz');

    expect(result).toBeNull();
  });

  it('re-throws as NoBlockchain when the blockchain is unavailable', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.handleLookupPartial.mockRejectedValue(new Error('NoBlockchain'));

    await expect(client.handleLookupPartial('abc')).rejects.toThrow(
      'NoBlockchain',
    );
  });
});
