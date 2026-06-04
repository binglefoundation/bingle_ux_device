describe('client native event handling', () => {
  it('does not throw when native onLog payload has an invalid timestamp', async () => {
    jest.resetModules();

    const listenerByEvent = new Map<string, (event: any) => void>();
    const reactNative = require('react-native');
    reactNative.NativeModules.BingleJsi = reactNative.NativeModules.BingleJsi ?? {};
    const addListenerSpy = jest
      .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
      .mockImplementation(function addListener(eventName: string, listener: (event: any) => void) {
        listenerByEvent.set(eventName, listener);
        return {
          remove: jest.fn(),
        };
      });

    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const { client } = require('../src/api/client');

    await client.getNatType();

    const onLog = listenerByEvent.get('onLog');
    expect(onLog).toBeDefined();

    expect(() => onLog?.({ level: 'ERROR', message: 'bad log payload' })).not.toThrow();

    addListenerSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });
});
