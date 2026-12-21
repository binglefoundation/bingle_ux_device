// Issue #42: with the keyboard up, the Report footer drops the bottom inset, which the
// keyboard covers, so the form keeps more room on a short screen such as a tablet in
// landscape. A keyboard shorter than the inset leaves it. Issue #79: on iOS the
// KeyboardAvoidingView gets the page sheet's offset from the top of the window.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import ReportScreen from '../src/screens/ReportScreen';
import { client, Message } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

const BOTTOM_INSET = 48;
// Where a page sheet's top sits in the window on an iPhone 15.
const SHEET_TOP = 54;

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 48, left: 0, right: 0 }),
}));

type KeyboardHandler = (event?: {
  endCoordinates?: { height: number };
}) => void;

const MESSAGES: Message[] = [
  {
    id: 'bad',
    text: 'something nasty',
    sender: 'bob',
    sentAt: new Date(Date.UTC(2026, 9, 15, 12)).toISOString(),
    signature: 'sig-bad',
    algoAddress: 'BOB_ADDR',
  },
];

describe('ReportScreen footer bottom inset', () => {
  // Every listener per event: KeyboardAvoidingView listens too.
  const handlers = new Map<string, KeyboardHandler[]>();

  beforeEach(() => {
    handlers.clear();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      eventName: string,
      handler: KeyboardHandler,
    ) => {
      handlers.set(eventName, [...(handlers.get(eventName) ?? []), handler]);
      return { remove: jest.fn() };
    }) as never);
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ALICE_ADDR',
      handle: 'alice',
    });
    jest.spyOn(client, 'getMessages').mockResolvedValue(MESSAGES);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: true, reportHandle: 'bingle_reports' });
    jest.spyOn(report, 'loadReportLog').mockResolvedValue([]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const navigation = { goBack: jest.fn(), popToTop: jest.fn() };
    const route = { params: { handle: 'bob', messageId: 'bad' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ReportScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return renderer!;
  };

  // The footer: the nearest View above the Next button with a bottom padding.
  const footerPaddingBottom = (
    renderer: ReactTestRenderer.ReactTestRenderer,
  ): number | undefined => {
    let node = renderer.root.findByProps({
      testID: 'report-review-button',
    }).parent;
    while (node) {
      if (node.type === View) {
        const padding = StyleSheet.flatten(node.props.style)?.paddingBottom;
        if (typeof padding === 'number') {
          return padding;
        }
      }
      node = node.parent;
    }
    return undefined;
  };

  const showKeyboard = async (height: number) => {
    const show = [...handlers.keys()].find(name => /Show$/.test(name));
    expect(show).toBeDefined();
    await ReactTestRenderer.act(async () => {
      handlers
        .get(show!)
        ?.forEach(handler => handler({ endCoordinates: { height } }));
    });
  };

  it('keeps the inset with no keyboard', async () => {
    const renderer = await render();
    expect(footerPaddingBottom(renderer)).toBe(BOTTOM_INSET + 12);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('drops the inset while a keyboard covers it, and restores it after', async () => {
    const renderer = await render();
    await showKeyboard(300);
    expect(footerPaddingBottom(renderer)).toBe(12);

    const hide = [...handlers.keys()].find(name => /Hide$/.test(name));
    expect(hide).toBeDefined();
    await ReactTestRenderer.act(async () => {
      handlers.get(hide!)?.forEach(handler => handler());
    });
    expect(footerPaddingBottom(renderer)).toBe(BOTTOM_INSET + 12);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('keeps the inset for a keyboard shorter than it', async () => {
    const renderer = await render();
    await showKeyboard(20);
    expect(footerPaddingBottom(renderer)).toBe(BOTTOM_INSET + 12);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  describe('keyboard offset', () => {
    // The screen's container: the KeyboardAvoidingView's parent.
    const layOut = async (renderer: ReactTestRenderer.ReactTestRenderer) => {
      const keyboardAvoiding = renderer.root.findByType(KeyboardAvoidingView);
      let container = keyboardAvoiding.parent;
      while (container && container.type !== View) {
        container = container.parent;
      }
      expect(container?.props.onLayout).toBeDefined();
      // The preset's mock View stubs measureInWindow; report where native
      // would place the sheet.
      if (container) {
        container.instance.measureInWindow = (
          callback: (x: number, y: number, w: number, h: number) => void,
        ) => callback(0, SHEET_TOP, 393, 798);
      }
      await ReactTestRenderer.act(async () => {
        container?.props.onLayout();
      });
      return renderer.root.findByType(KeyboardAvoidingView);
    };

    it('gives the KeyboardAvoidingView the sheet offset on iOS', async () => {
      const renderer = await render();
      const keyboardAvoiding = await layOut(renderer);
      expect(keyboardAvoiding.props.keyboardVerticalOffset).toBe(SHEET_TOP);
      ReactTestRenderer.act(() => renderer.unmount());
    });

    it('leaves the offset at 0 on Android', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      const renderer = await render();
      const keyboardAvoiding = await layOut(renderer);
      expect(keyboardAvoiding.props.keyboardVerticalOffset).toBe(0);
      ReactTestRenderer.act(() => renderer.unmount());
    });
  });
});
