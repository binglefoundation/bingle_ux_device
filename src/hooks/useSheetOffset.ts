import { useState } from 'react';
import { LayoutChangeEvent, Platform, useWindowDimensions } from 'react-native';

/**
 * On iOS, how far a screen's top sits below the top of the window, for a
 * KeyboardAvoidingView's keyboardVerticalOffset (#79). KeyboardAvoidingView
 * places itself by its layout frame, relative to its parent, so in a page
 * sheet, whose top sits below the status bar, it misses the sheet's offset and
 * pads too little for the keyboard.
 *
 * measureInWindow can't find the offset: it reads the layout tree, which
 * places the sheet at the top of the window (it reports 0). A sheet is
 * anchored to the window's bottom, though, so its top is the window's height
 * less the screen's. Attach `onLayout` to the screen's container, the
 * KeyboardAvoidingView's parent. If a sheet stops short of the bottom (an iPad
 * form sheet), the offset comes out too large, which leaves a gap above the
 * keyboard rather than hiding what is behind it. On Android it stays 0.
 */
export function useSheetOffset() {
  const { height: windowHeight } = useWindowDimensions();
  const [screenHeight, setScreenHeight] = useState<number | undefined>(
    undefined,
  );

  const onLayout = (event: LayoutChangeEvent) =>
    setScreenHeight(event.nativeEvent.layout.height);

  const offset =
    Platform.OS === 'ios' && screenHeight !== undefined
      ? Math.max(windowHeight - screenHeight, 0)
      : 0;

  return { onLayout, offset };
}
