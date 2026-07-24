describe('client native event handling', () => {
  it('forwards native onLog payload as bingle:onLog without duplicate console logging when listeners exist', async () => {
    jest.resetModules();

    const listenerByEvent = new Map<string, (event: any) => void>();
    const reactNative: any = require('react-native');
    reactNative.NativeModules.BingleJsi =
      reactNative.NativeModules.BingleJsi ?? {};
    const addListenerSpy = jest
      .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
      .mockImplementation((...args: unknown[]) => {
        const eventName = args[0] as string;
        const listener = args[1] as (event: any) => void;
        listenerByEvent.set(eventName, listener);
        return {
          remove: jest.fn(),
        };
      });

    const listenerCountSpy = jest
      .spyOn(reactNative.DeviceEventEmitter, 'listenerCount')
      .mockImplementation((...args: unknown[]) =>
        args[0] === 'bingle:onLog' ? 1 : 0,
      );

    const emitSpy = jest.spyOn(reactNative.DeviceEventEmitter, 'emit');
    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => undefined);
    const consoleWarnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const consoleDebugSpy = jest
      .spyOn(console, 'debug')
      .mockImplementation(() => undefined);
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const { client } = require('../src/api/client');

    await client.getNatType();

    emitSpy.mockClear();
    consoleLogSpy.mockClear();
    consoleWarnSpy.mockClear();
    consoleDebugSpy.mockClear();
    consoleErrorSpy.mockClear();

    const onLog = listenerByEvent.get('onLog');
    expect(onLog).toBeDefined();

    expect(() =>
      onLog?.({ level: 'ERROR', message: 'bad log payload' }),
    ).not.toThrow();

    expect(emitSpy).toHaveBeenCalledWith('bingle:onLog', {
      level: 'ERROR',
      timestamp: expect.any(String),
      message: 'bad log payload',
      line: expect.stringContaining('[Bingle/ERROR]'),
    });
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(consoleDebugSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).not.toHaveBeenCalled();

    addListenerSpy.mockRestore();
    listenerCountSpy.mockRestore();
    emitSpy.mockRestore();
    consoleLogSpy.mockRestore();
    consoleWarnSpy.mockRestore();
    consoleDebugSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it('falls back to console logging when no bingle:onLog listeners are attached', async () => {
    jest.resetModules();

    const listenerByEvent = new Map<string, (event: any) => void>();
    const reactNative: any = require('react-native');
    reactNative.NativeModules.BingleJsi =
      reactNative.NativeModules.BingleJsi ?? {};
    const addListenerSpy = jest
      .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
      .mockImplementation((...args: unknown[]) => {
        const eventName = args[0] as string;
        const listener = args[1] as (event: any) => void;
        listenerByEvent.set(eventName, listener);
        return {
          remove: jest.fn(),
        };
      });

    const listenerCountSpy = jest
      .spyOn(reactNative.DeviceEventEmitter, 'listenerCount')
      .mockImplementation(() => 0);

    const emitSpy = jest.spyOn(reactNative.DeviceEventEmitter, 'emit');
    const consoleLogSpy = jest
      .spyOn(console, 'log')
      .mockImplementation(() => undefined);
    const consoleWarnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);
    const consoleDebugSpy = jest
      .spyOn(console, 'debug')
      .mockImplementation(() => undefined);
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const { client } = require('../src/api/client');

    await client.getNatType();

    emitSpy.mockClear();
    consoleLogSpy.mockClear();
    consoleWarnSpy.mockClear();
    consoleDebugSpy.mockClear();
    consoleErrorSpy.mockClear();

    const onLog = listenerByEvent.get('onLog');
    expect(onLog).toBeDefined();

    expect(() =>
      onLog?.({ level: 'ERROR', message: 'bad log payload' }),
    ).not.toThrow();

    expect(emitSpy).toHaveBeenCalledWith('bingle:onLog', {
      level: 'ERROR',
      timestamp: expect.any(String),
      message: 'bad log payload',
      line: expect.stringContaining('[Bingle/ERROR]'),
    });
    expect(consoleLogSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
    expect(consoleDebugSpy).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[Bingle/ERROR]'),
    );

    addListenerSpy.mockRestore();
    listenerCountSpy.mockRestore();
    emitSpy.mockRestore();
    consoleLogSpy.mockRestore();
    consoleWarnSpy.mockRestore();
    consoleDebugSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });
});
