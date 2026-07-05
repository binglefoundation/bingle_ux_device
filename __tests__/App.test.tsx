/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { BingleJsi } from 'react-native-bingle-jsi';
import App from '../App';
import { client } from '../src/api/client';

test('calls BingleJsi.start when keypair status is ACTIVE', async () => {
  jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
    status: 'ACTIVE',
    requiredAlgo: 1,
    address: 'TEST_ADDRESS',
    handle: 'alice',
  });

  const startSpy = jest.spyOn(BingleJsi, 'start').mockResolvedValue(undefined);

  let testRenderer: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(async () => {
    testRenderer = ReactTestRenderer.create(<App />);
  });

  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });

  expect(startSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    testRenderer!.unmount();
  });
});
