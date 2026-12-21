import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { HostInstance } from 'react-native';

type Navigation = {
  addListener?: (event: 'transitionEnd', callback: () => void) => () => void;
};

/**
 * On iOS, how far a view's top sits below the top of the window, for a
 * KeyboardAvoidingView's keyboardVerticalOffset (#79). KeyboardAvoidingView
 * places itself by its layout frame, relative to its parent, so in a page
 * sheet, whose top sits below the status bar, it misses the sheet's offset and
 * pads too little for the keyboard.
 *
 * Attach `ref` and `onLayout` to the KeyboardAvoidingView's parent. It measures
 * on layout and again when the screen's transition ends, since a sheet can
 * still be sliding up at its first layout. KeyboardAvoidingView reads the
 * offset only on keyboard and layout events, so it must be right before the
 * keyboard shows. On Android it stays 0.
 */
export function useWindowTop(navigation?: Navigation) {
  const ref = useRef<HostInstance>(null);
  const [top, setTop] = useState(0);

  const measure = useCallback(() => {
    if (Platform.OS !== 'ios') {
      return;
    }
    ref.current?.measureInWindow((_x, y) => {
      if (Number.isFinite(y)) {
        setTop(y);
      }
    });
  }, []);

  useEffect(() => {
    if (typeof navigation?.addListener !== 'function') {
      return undefined;
    }
    return navigation.addListener('transitionEnd', measure);
  }, [navigation, measure]);

  return { ref, onLayout: measure, top };
}
