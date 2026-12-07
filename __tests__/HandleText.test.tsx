import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text, View } from 'react-native';
import HandleText, {
  HANDLE_MIN_FONT_SCALE,
} from '../src/components/HandleText';

// Issue bingle_ux_rn#42: a handle shows in full, shrinking to HANDLE_MIN_FONT_SCALE and
// then wrapping. Jest can't lay out text, so each test reports the widths
// native would: the room given (onLayout) and the text's lines (onTextLayout).
describe('HandleText', () => {
  const FONT_SIZE = 20;
  const HANDLE = 'very_long_user_handle';

  const render = async (text = HANDLE) => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <HandleText style={{ fontSize: FONT_SIZE }}>{text}</HandleText>,
      );
    });
    return renderer!;
  };

  const text = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findByType(Text);

  const fontSize = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    Object.assign({}, ...text(renderer).props.style.flat()).fontSize;

  const measure = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    available: number,
    lineWidths: number[],
  ) => {
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByType(View)
        .props.onLayout({ nativeEvent: { layout: { width: available } } });
      text(renderer).props.onTextLayout({
        nativeEvent: { lines: lineWidths.map(width => ({ width })) },
      });
    });
  };

  it('measures at full size with no line limit first', async () => {
    const renderer = await render();

    expect(fontSize(renderer)).toBe(FONT_SIZE);
    expect(text(renderer).props.numberOfLines).toBeUndefined();
    expect(text(renderer).props.children).toBe(HANDLE);
  });

  it('keeps one line at full size when the handle fits', async () => {
    const renderer = await render();
    await measure(renderer, 200, [150]);

    expect(fontSize(renderer)).toBe(FONT_SIZE);
    expect(text(renderer).props.numberOfLines).toBe(1);
    expect(text(renderer).props.adjustsFontSizeToFit).toBe(false);
  });

  it('shrinks to one line when it fits at no less than the minimum scale', async () => {
    const renderer = await render();
    // Natural width 120 in 100: a scale of about 0.82.
    await measure(renderer, 100, [100, 20]);

    const size = fontSize(renderer);
    expect(size).toBeLessThan(FONT_SIZE * (100 / 120));
    expect(size).toBeGreaterThan(FONT_SIZE * HANDLE_MIN_FONT_SCALE);
    expect(text(renderer).props.numberOfLines).toBe(1);
  });

  it('wraps at the minimum size when shrinking is not enough', async () => {
    const renderer = await render();
    await measure(renderer, 100, [100, 100, 100]);

    expect(fontSize(renderer)).toBe(FONT_SIZE * HANDLE_MIN_FONT_SCALE);
    expect(text(renderer).props.numberOfLines).toBeUndefined();
    expect(text(renderer).props.children).toBe(HANDLE);
  });

  it('ignores the narrower width a shrunk handle reports', async () => {
    const renderer = await render();
    await measure(renderer, 100, [100, 20]);
    const shrunk = fontSize(renderer);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByType(View)
        .props.onLayout({ nativeEvent: { layout: { width: 80 } } });
    });

    expect(fontSize(renderer)).toBe(shrunk);
  });

  it('measures again for a new handle', async () => {
    const renderer = await render();
    await measure(renderer, 100, [100, 100, 100]);

    await ReactTestRenderer.act(async () => {
      renderer.update(
        <HandleText style={{ fontSize: FONT_SIZE }}>short</HandleText>,
      );
    });

    expect(fontSize(renderer)).toBe(FONT_SIZE);
    expect(text(renderer).props.numberOfLines).toBeUndefined();
  });
});
