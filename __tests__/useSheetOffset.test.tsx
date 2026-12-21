// Issue #79: on iOS, a page sheet's offset from the top of the window, for a
// KeyboardAvoidingView: the window's height less the screen's, since a sheet
// is anchored to the window's bottom. Jest does no layout, so each test
// reports the screen's height as native would.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Dimensions, Platform, Text, View } from 'react-native';
import { useSheetOffset } from '../src/hooks/useSheetOffset';

// The jest preset's window height.
const WINDOW_HEIGHT = Dimensions.get('window').height;
// Where a page sheet's top sits, as measured on an iPhone 17 simulator (an
// 812 pt sheet in an 874 pt window).
const SHEET_TOP = 62;

const Probe = () => {
  const sheetOffset = useSheetOffset();
  return (
    <View onLayout={sheetOffset.onLayout} testID="probe">
      <Text testID="offset">{String(sheetOffset.offset)}</Text>
    </View>
  );
};

describe('useSheetOffset', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Probe />);
    });
    return renderer!;
  };

  const offset = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findByProps({ testID: 'offset' }).props.children;

  const layOut = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    height: number,
  ) =>
    ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'probe' })
        .props.onLayout({ nativeEvent: { layout: { height } } });
    });

  it('is 0 until laid out, then the room above a page sheet', async () => {
    const renderer = await render();
    expect(offset(renderer)).toBe('0');
    await layOut(renderer, WINDOW_HEIGHT - SHEET_TOP);
    expect(offset(renderer)).toBe(String(SHEET_TOP));
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('is 0 for a screen that fills the window', async () => {
    const renderer = await render();
    await layOut(renderer, WINDOW_HEIGHT);
    expect(offset(renderer)).toBe('0');
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('stays 0 on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const renderer = await render();
    await layOut(renderer, WINDOW_HEIGHT - SHEET_TOP);
    expect(offset(renderer)).toBe('0');
    ReactTestRenderer.act(() => renderer.unmount());
  });
});
