// Issue #79: on iOS, a view's offset from the top of the window, measured on
// layout and when the screen's transition ends, for a KeyboardAvoidingView in a
// page sheet. Jest does no layout, so each test reports where native would
// place the view.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Platform, Text, View } from 'react-native';
import { useWindowTop } from '../src/hooks/useWindowTop';

type Navigation = Parameters<typeof useWindowTop>[0];

const Probe = ({ navigation }: { navigation?: Navigation }) => {
  const windowTop = useWindowTop(navigation);
  return (
    <View ref={windowTop.ref} onLayout={windowTop.onLayout} testID="probe">
      <Text testID="top">{String(windowTop.top)}</Text>
    </View>
  );
};

describe('useWindowTop', () => {
  let windowY: number;

  beforeEach(() => {
    windowY = 54;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async (navigation?: Navigation) => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Probe navigation={navigation} />);
    });
    return renderer!;
  };

  const top = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findByProps({ testID: 'top' }).props.children;

  // The preset's mock View stubs measureInWindow; report where native would
  // place the view.
  const probe = (renderer: ReactTestRenderer.ReactTestRenderer) => {
    const node = renderer.root.findByProps({ testID: 'probe' });
    node.instance.measureInWindow = (
      callback: (x: number, y: number, w: number, h: number) => void,
    ) => callback(0, windowY, 393, 798);
    return node;
  };

  const layout = async (renderer: ReactTestRenderer.ReactTestRenderer) =>
    ReactTestRenderer.act(async () => {
      probe(renderer).props.onLayout();
    });

  it('is 0 until measured, then the window offset on layout', async () => {
    const renderer = await render();
    expect(top(renderer)).toBe('0');
    await layout(renderer);
    expect(top(renderer)).toBe('54');
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('measures again when the transition ends', async () => {
    let onTransitionEnd: (() => void) | undefined;
    const remove = jest.fn();
    const navigation: Navigation = {
      addListener: jest.fn((event, callback) => {
        expect(event).toBe('transitionEnd');
        onTransitionEnd = callback;
        return remove;
      }),
    };
    const renderer = await render(navigation);
    windowY = 10; // still sliding up at the first layout
    await layout(renderer);
    expect(top(renderer)).toBe('10');

    windowY = 54;
    expect(onTransitionEnd).toBeDefined();
    probe(renderer);
    await ReactTestRenderer.act(async () => {
      onTransitionEnd?.();
    });
    expect(top(renderer)).toBe('54');

    ReactTestRenderer.act(() => renderer.unmount());
    expect(remove).toHaveBeenCalled();
  });

  it('stays 0 on Android', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const renderer = await render();
    await layout(renderer);
    expect(top(renderer)).toBe('0');
    ReactTestRenderer.act(() => renderer.unmount());
  });
});
