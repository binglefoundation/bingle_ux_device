import { quietReleaseLogs } from '../src/quietReleaseLogs';

const METHODS = ['log', 'info', 'debug', 'trace', 'warn', 'error'] as const;

describe('log privacy', () => {
  const globals = globalThis as unknown as { __DEV__: boolean };
  const original = Object.fromEntries(METHODS.map(m => [m, console[m]]));
  let output: unknown[][];

  beforeEach(() => {
    output = [];
    METHODS.forEach(m => {
      console[m] = (...args: unknown[]) => {
        output.push(args);
      };
    });
  });

  afterEach(() => {
    Object.assign(console, original);
    globals.__DEV__ = true;
    jest.restoreAllMocks();
  });

  it('drops everything below a warning in a release build', () => {
    quietReleaseLogs(false);
    METHODS.forEach(m => console[m](m));
    expect(output).toEqual([['warn'], ['error']]);
  });

  it('leaves the console alone in a development build', () => {
    quietReleaseLogs(true);
    METHODS.forEach(m => console[m](m));
    expect(output).toHaveLength(METHODS.length);
  });

  it('quiets the console before index.js loads anything else', () => {
    const index: string = jest
      .requireActual('fs')
      .readFileSync(
        (require as unknown as { resolve(path: string): string }).resolve(
          '../index.js',
        ),
        'utf8',
      );
    const imports = index.match(/^import .*$/gm) ?? [];
    expect(imports[0]).toBe("import './src/quietReleaseLogs';");
  });

  // Starts a fresh client, recording the native listeners it registers.
  async function startClient() {
    jest.resetModules();
    const listeners = new Map<string, (event: unknown) => void>();
    const reactNative = require('react-native');
    reactNative.NativeModules.BingleJsi =
      reactNative.NativeModules.BingleJsi ?? {};
    jest
      .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
      .mockImplementation((...args: unknown[]) => {
        listeners.set(args[0] as string, args[1] as (event: unknown) => void);
        return { remove: jest.fn() };
      });
    const { BingleJsi, initBingleJsi } = require('react-native-bingle-jsi');
    BingleJsi.setLogCallback = jest.fn(async () => undefined);
    const { client } = require('../src/api/client');
    await client.getNatType();
    return { client, BingleJsi, initBingleJsi, listeners };
  }

  it.each([
    [true, 'INFO'],
    [false, 'WARN'],
  ])('with __DEV__ %s, asks the engine for %s logs', async (dev, level) => {
    globals.__DEV__ = dev;
    const { BingleJsi, initBingleJsi } = await startClient();
    expect(BingleJsi.setLogCallback).toHaveBeenCalledWith(level);
    expect(initBingleJsi).toHaveBeenCalledWith(
      expect.objectContaining({ log_level: dev ? 'debug' : 'warn' }),
    );
  });

  it('never logs a message sent or received, even in development', async () => {
    const { client, BingleJsi, listeners } = await startClient();
    BingleJsi.queueMessage = jest.fn(async () => undefined);
    await client.queueMessage('sam-secret-handle', 'secret outbound text');
    expect(BingleJsi.queueMessage).toHaveBeenCalled();
    const onMessage = listeners.get('onMessage');
    expect(onMessage).toBeDefined();
    onMessage?.({
      sender_handle: 'sam-secret-handle',
      sender_id: 'secret-id',
      message: 'secret inbound text',
    });
    expect(JSON.stringify(output)).not.toContain('secret');
  });
});
