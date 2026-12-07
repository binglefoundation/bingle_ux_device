// The device lock and the sealed state file (issue bingle_ux_rn#142): the key is wiped as
// the device locks, and the unlock is passed on.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { client } from '../src/api/client';
import * as protectedData from '../src/api/protectedData';
import { useProtectedData } from '../src/hooks/useProtectedData';

describe('useProtectedData', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('forgets the state file key on lock and reports the unlock', async () => {
    let handlers: { willLock: () => void; didUnlock: () => void } | null = null;
    const unsubscribe = jest.fn();
    jest.spyOn(protectedData, 'onProtectedDataChange').mockImplementation(h => {
      handlers = h;
      return unsubscribe;
    });
    const forget = jest
      .spyOn(client, 'forgetStateKey')
      .mockResolvedValue(undefined);
    const onUnlock = jest.fn();

    const Probe = () => {
      useProtectedData(onUnlock);
      return null;
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Probe />);
    });

    handlers!.willLock();
    expect(forget).toHaveBeenCalledTimes(1);
    handlers!.didUnlock();
    expect(onUnlock).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      renderer!.unmount();
    });
    expect(unsubscribe).toHaveBeenCalled();
  });
});
