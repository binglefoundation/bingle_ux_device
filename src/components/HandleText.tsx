import React, { useState } from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  Text,
  TextLayoutEvent,
  TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';

/** The smallest font size, as a fraction of the style's, before wrapping. */
export const HANDLE_MIN_FONT_SCALE = 0.75;

const DEFAULT_FONT_SIZE = 14;

// Glyph widths don't scale exactly with font size; leave a little slack so a
// shrunk handle isn't clipped by rounding.
const FIT_MARGIN = 0.98;

type Props = {
  children: string;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

type Measurement = {
  key: string;
  natural?: number;
  available?: number;
};

/**
 * Shows a handle in full (bingle_ux_rn#42): unchanged when it fits on one line, else one
 * line at the size that fits, down to HANDLE_MIN_FONT_SCALE of the style's
 * font size, else wrapped at that size.
 *
 * It first renders at the style's size with no line limit, and measures the
 * text's natural width (the sum of its lines) and the width it is given. It
 * measures only then: once the text shrinks, a parent sized to its content
 * would report less room. A new text or window width measures again.
 */
const HandleText = ({ children, style, testID }: Props) => {
  const baseFontSize = StyleSheet.flatten(style)?.fontSize ?? DEFAULT_FONT_SIZE;
  const { width: windowWidth } = useWindowDimensions();
  const key = `${windowWidth}|${children}`;
  const [measured, setMeasured] = useState<Measurement>({ key });

  const current: Measurement = measured.key === key ? measured : { key };
  const { natural, available } = current;
  const measuring = natural === undefined || available === undefined;
  const scale =
    measuring || natural <= available ? 1 : (FIT_MARGIN * available) / natural;
  const wrap = scale < HANDLE_MIN_FONT_SCALE;
  const fontSize = baseFontSize * (wrap ? HANDLE_MIN_FONT_SCALE : scale);

  const record = (update: Partial<Measurement>) =>
    setMeasured(previous => ({
      ...(previous.key === key ? previous : { key }),
      ...update,
    }));

  const onLayout = (event: LayoutChangeEvent) => {
    if (measuring) {
      record({ available: event.nativeEvent.layout.width });
    }
  };

  const onTextLayout = (event: TextLayoutEvent) =>
    record({
      natural: event.nativeEvent.lines.reduce(
        (sum, line) => sum + line.width,
        0,
      ),
    });

  return (
    <View style={wrapperStyle} onLayout={onLayout}>
      <Text
        style={[style, { fontSize }]}
        numberOfLines={measuring || wrap ? undefined : 1}
        adjustsFontSizeToFit={!measuring && !wrap && scale < 1}
        minimumFontScale={HANDLE_MIN_FONT_SCALE}
        onTextLayout={measuring ? onTextLayout : undefined}
        testID={testID}
      >
        {children}
      </Text>
    </View>
  );
};

// Fill the parent's width, so the width measured is the room the parent gives,
// not the text's own width.
const wrapperStyle = { alignSelf: 'stretch' } as const;

export default HandleText;
