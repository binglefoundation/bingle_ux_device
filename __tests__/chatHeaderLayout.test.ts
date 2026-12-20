import { isCompactChatHeader } from '../src/screens/chatHeaderLayout';

// Issue #42: the chat header is compact only on Android, in landscape, with a docked
// keyboard covering the bottom inset.
describe('isCompactChatHeader', () => {
  const landscape = { width: 1280, height: 800 };
  const portrait = { width: 800, height: 1280 };

  it('is compact on Android in landscape with a docked keyboard', () => {
    expect(
      isCompactChatHeader({
        os: 'android',
        ...landscape,
        keyboardCoversInset: true,
      }),
    ).toBe(true);
  });

  it.each([
    [
      'iOS in landscape with a keyboard',
      { os: 'ios', ...landscape, keyboardCoversInset: true },
    ],
    [
      'Android in portrait with a keyboard',
      { os: 'android', ...portrait, keyboardCoversInset: true },
    ],
    [
      'Android in landscape with no keyboard',
      { os: 'android', ...landscape, keyboardCoversInset: false },
    ],
    [
      'a square window',
      { os: 'android', width: 900, height: 900, keyboardCoversInset: true },
    ],
  ])('is full for %s', (_label, layout) => {
    expect(isCompactChatHeader(layout)).toBe(false);
  });
});
