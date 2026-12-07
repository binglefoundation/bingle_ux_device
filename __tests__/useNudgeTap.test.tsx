/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Text } from 'react-native';
import {
  CHECKING_FOR_MESSAGES_TIMEOUT_MS,
  useNudgeTap,
} from '../src/hooks/useNudgeTap';
import { client } from '../src/api/client';

// Probe component: renders the hook's state and exposes its dismiss so the test
// can drive both the tap and the clear side.
let latestDismiss: () => void = () => {};
const Probe = ({ active }: { active: boolean }) => {
  const { checkingForMessages, mailboxCheck, dismissCheckingForMessages } =
    useNudgeTap(active);
  latestDismiss = dismissCheckingForMessages;
  return (
    <>
      <Text>{checkingForMessages ? 'CHECKING' : 'IDLE'}</Text>
      <Text>
        {mailboxCheck
          ? `${mailboxCheck.stage}:${mailboxCheck.read}:${mailboxCheck.retryInSecs}`
          : 'none'}
      </Text>
    </>
  );
};

const textValues = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByType(Text).map(node => node.props.children);

// Wire NativeModules.BingleApns + capture the bingle:nudgeTap listener the hook
// attaches, so tests can fire a tap by hand.
const installApnsMock = () => {
  const reactNative: any = require('react-native');
  // addListener/removeListeners make it a valid event-emitting module, so
  // NativeEventEmitter does not warn.
  reactNative.NativeModules.BingleApns = reactNative.NativeModules
    .BingleApns ?? {
    requestPermission: jest.fn(),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  const remove = jest.fn();
  const listeners = new Map<string, (event?: unknown) => void>();
  const addListenerSpy = jest
    .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
    .mockImplementation((...args: unknown[]) => {
      listeners.set(args[0] as string, args[1] as (event?: unknown) => void);
      return { remove };
    });
  return { listeners, remove, addListenerSpy };
};

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  const reactNative: any = require('react-native');
  delete reactNative.NativeModules.BingleApns;
});

test('raises the affordance and drives the existing session on a nudge tap', async () => {
  const { listeners } = installApnsMock();
  const foregroundSpy = jest
    .spyOn(client, 'foregrounding')
    .mockResolvedValue(undefined);

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });

  // Idle until a tap arrives.
  expect(textValues(renderer!)).toContain('IDLE');
  const onNudge = listeners.get('bingle:nudgeTap');
  expect(onNudge).toBeDefined();

  // The tap shows the affordance and reuses the existing session to sync.
  await ReactTestRenderer.act(async () => {
    onNudge!();
  });
  expect(textValues(renderer!)).toContain('CHECKING');
  expect(foregroundSpy).toHaveBeenCalledTimes(1);

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
});

// Render the probe and tap a nudge, so the affordance is up.
const renderAndTap = async () => {
  const { listeners } = installApnsMock();
  jest.spyOn(client, 'foregrounding').mockResolvedValue(undefined);
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });
  const tap = async () => {
    await ReactTestRenderer.act(async () => {
      listeners.get('bingle:nudgeTap')!();
    });
  };
  await tap();
  expect(textValues(renderer!)).toContain('CHECKING');
  return { renderer: renderer!, tap };
};

test('clears on any inbound message before the engine reports progress (bingle_ux_rn#100)', async () => {
  const { renderer } = await renderAndTap();

  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMessage', {
      sender_handle: 'someone-else',
      message: { text: 'hi', delivery_route: 'StoreAndForward' },
    });
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('clears when the engine reports a finished Mailbox check (bingle_ux_rn#100)', async () => {
  const { renderer } = await renderAndTap();

  // Nothing was waiting: the check read 0 messages, and that still clears it.
  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMailboxChecked', { read: 0 });
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

// Emit an engine progress event, as client.ts forwards it.
const progress = async (event: {
  stage: 'connecting' | 'reading' | 'unreachable';
  read: number;
  retry_in_secs?: number;
}) => {
  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMailboxProgress', event);
  });
};

const message = async () => {
  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMessage', {
      sender_handle: 'someone',
      message: { text: 'hi', delivery_route: 'StoreAndForward' },
    });
  });
};

test('starts at the app stage, then follows the engine stages (bingle_ux_rn#174)', async () => {
  const { renderer } = await renderAndTap();
  expect(textValues(renderer)).toContain('starting:0:null');

  await progress({ stage: 'connecting', read: 0 });
  expect(textValues(renderer)).toContain('connecting:0:null');

  await progress({ stage: 'reading', read: 0 });
  expect(textValues(renderer)).toContain('reading:0:null');

  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMailboxChecked', { read: 0 });
  });
  expect(textValues(renderer)).toContain('IDLE');
  expect(textValues(renderer)).toContain('none');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('counts messages once the engine reports progress, and stays up (bingle_ux_rn#174)', async () => {
  const { renderer } = await renderAndTap();
  await progress({ stage: 'connecting', read: 0 });
  await progress({ stage: 'reading', read: 0 });

  await message();
  await message();
  expect(textValues(renderer)).toContain('CHECKING');
  expect(textValues(renderer)).toContain('reading:2:null');

  // A later count from the engine never lowers the count.
  await progress({ stage: 'reading', read: 1 });
  expect(textValues(renderer)).toContain('reading:2:null');
  await progress({ stage: 'reading', read: 3 });
  expect(textValues(renderer)).toContain('reading:3:null');

  await ReactTestRenderer.act(async () => {
    DeviceEventEmitter.emit('bingle:onMailboxChecked', { read: 3 });
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('shows an unreachable Mailbox with its retry, then recovers (bingle_ux_rn#174)', async () => {
  const { renderer } = await renderAndTap();
  await progress({ stage: 'unreachable', read: 0, retry_in_secs: 40 });
  expect(textValues(renderer)).toContain('unreachable:0:40');

  await progress({ stage: 'connecting', read: 0 });
  expect(textValues(renderer)).toContain('connecting:0:null');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('a second tap during a check keeps its stage and count (bingle_ux_rn#174)', async () => {
  const { renderer, tap } = await renderAndTap();
  await progress({ stage: 'reading', read: 0 });
  await message();

  await tap();
  expect(textValues(renderer)).toContain('reading:1:null');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('each engine event restarts the timeout (bingle_ux_rn#174)', async () => {
  jest.useFakeTimers();
  const { renderer } = await renderAndTap();

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS - 1);
  });
  await progress({ stage: 'connecting', read: 0 });
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS - 1);
  });
  expect(textValues(renderer)).toContain('CHECKING');

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('an announced retry stretches the timeout past the retry (bingle_ux_rn#174)', async () => {
  jest.useFakeTimers();
  const { renderer } = await renderAndTap();
  await progress({ stage: 'unreachable', read: 0, retry_in_secs: 40 });

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS + 40000 - 1);
  });
  expect(textValues(renderer)).toContain('CHECKING');

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('clears after the timeout when nothing else clears it (bingle_ux_rn#100)', async () => {
  jest.useFakeTimers();
  const { renderer } = await renderAndTap();

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS - 1);
  });
  expect(textValues(renderer)).toContain('CHECKING');

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('a second tap while checking restarts the timeout', async () => {
  jest.useFakeTimers();
  const { renderer, tap } = await renderAndTap();

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS / 2);
  });
  await tap();
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(CHECKING_FOR_MESSAGES_TIMEOUT_MS - 1);
  });
  expect(textValues(renderer)).toContain('CHECKING');

  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(1);
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('clears when the banner is tapped', async () => {
  const { renderer } = await renderAndTap();

  await ReactTestRenderer.act(async () => {
    latestDismiss();
  });
  expect(textValues(renderer)).toContain('IDLE');

  ReactTestRenderer.act(() => renderer.unmount());
});

test('stops listening for messages once cleared', async () => {
  const { renderer } = await renderAndTap();
  const listening = () =>
    (DeviceEventEmitter as any).listenerCount('bingle:onMailboxChecked');
  expect(listening()).toBe(1);

  await ReactTestRenderer.act(async () => {
    latestDismiss();
  });
  expect(listening()).toBe(0);

  ReactTestRenderer.act(() => renderer.unmount());
});

test('does not subscribe until the account is ACTIVE', async () => {
  const { addListenerSpy } = installApnsMock();

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={false} />);
  });

  expect(addListenerSpy).not.toHaveBeenCalled();
  expect(textValues(renderer!)).toContain('IDLE');

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
});

test('removes the native listener on unmount', async () => {
  const { remove } = installApnsMock();

  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(<Probe active={true} />);
  });

  ReactTestRenderer.act(() => {
    renderer!.unmount();
  });
  expect(remove).toHaveBeenCalledTimes(1);
});
