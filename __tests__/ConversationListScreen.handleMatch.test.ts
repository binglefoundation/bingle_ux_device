import { normalizeHandleForMatch } from '../src/screens/ConversationListScreen';

describe('ConversationListScreen handle normalization', () => {
  it.each([
    ['Fred123', 'fred123'],
    ['James.Jones', 'jamesjones'],
    ['james-jones', 'jamesjones'],
    ['#user$100', 'user100'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeHandleForMatch(input)).toBe(expected);
  });

  it('matches registered and searched handles using normalized form', () => {
    const registeredHandle = 'James.Jones';
    const searchedHandle = 'james-jones';

    expect(normalizeHandleForMatch(registeredHandle)).toBe(
      normalizeHandleForMatch(searchedHandle),
    );
  });
});
