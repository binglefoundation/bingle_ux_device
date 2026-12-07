// Registering for push (issue bingle_ux_rn#10), and asking for notification permission only
// in a build that does (bingle_ux_rn#225).
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import * as notify from '../src/api/notify';
import { usePushRegistration } from '../src/hooks/usePushRegistration';

const Harness = ({ active }: { active: boolean }) => {
  usePushRegistration(active);
  return null;
};

describe('usePushRegistration', () => {
  const requestPermission = jest.fn();
  const remove = jest.fn();
  let emit: (event: { token: string }) => void;
  let addListener: jest.SpyInstance;
  let renderer: ReactTestRenderer.ReactTestRenderer;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, 'OS', 'ios');
    NativeModules.BingleApns = {
      requestPermission,
      addListener: jest.fn(),
      removeListeners: jest.fn(),
    };
    addListener = jest
      .spyOn(NativeEventEmitter.prototype, 'addListener')
      .mockImplementation(((
        name: string,
        listener: (event: { token: string }) => void,
      ) => {
        expect(name).toBe('bingle:apnsToken');
        emit = listener;
        return { remove };
      }) as never);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(notify, 'syncPushRegistration').mockResolvedValue(true);
  });
  afterEach(() => {
    ReactTestRenderer.act(() => renderer.unmount());
    delete NativeModules.BingleApns;
    jest.restoreAllMocks();
  });

  const render = (active = true) =>
    ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Harness active={active} />);
    });
  const enabled = (value: boolean) =>
    jest.spyOn(notify, 'pushRegistrationEnabled').mockResolvedValue(value);

  it('asks for permission after listening, and registers the token', async () => {
    enabled(true);
    await render();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(addListener.mock.invocationCallOrder[0]).toBeLessThan(
      requestPermission.mock.invocationCallOrder[0],
    );
    emit({ token: 'tok' });
    expect(notify.syncPushRegistration).toHaveBeenCalledWith('tok');
  });

  it('asks for nothing in a build that does not register', async () => {
    enabled(false);
    await render();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(addListener).not.toHaveBeenCalled();
  });

  it('asks for nothing before the account is active', async () => {
    const check = enabled(true);
    await render(false);
    expect(check).not.toHaveBeenCalled();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('asks for nothing off iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    enabled(true);
    await render();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('asks for nothing when it goes inactive before the config is read', async () => {
    let resolve: (value: boolean) => void = () => {};
    jest
      .spyOn(notify, 'pushRegistrationEnabled')
      .mockReturnValue(new Promise(done => (resolve = done)));
    await render();
    await ReactTestRenderer.act(async () => {
      renderer.update(<Harness active={false} />);
    });
    await ReactTestRenderer.act(async () => resolve(true));
    expect(requestPermission).not.toHaveBeenCalled();
    expect(addListener).not.toHaveBeenCalled();
  });

  it('stops listening when it goes inactive', async () => {
    enabled(true);
    await render();
    await ReactTestRenderer.act(async () => {
      renderer.update(<Harness active={false} />);
    });
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing, and reports it, when the config check fails', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest
      .spyOn(notify, 'pushRegistrationEnabled')
      .mockRejectedValue(new Error('unreadable'));
    await render();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });
});
