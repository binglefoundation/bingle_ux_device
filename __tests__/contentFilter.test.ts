// The outbound content filter (issue bingle_ux_rn#32): obscenity-backed matching, the
// bundled word-list adjustments, and the policy-driven enable/disable. See
// src/api/contentFilter.ts.
import * as messaging from '../src/api/messagingSettings';
import { EffectiveMessaging } from '../src/api/messagingSettings';
import {
  buildDataset,
  createContentFilter,
  loadContentFilter,
} from '../src/api/contentFilter';

describe('content filter', () => {
  const filter = createContentFilter(true);

  it('matches a plain blocked word and censors it', () => {
    const result = filter.check('well fuck that');
    expect(result.matched).toBe(true);
    expect(result.matches).toEqual(['fuck']);
    expect(result.censored).not.toContain('fuck');
    expect(result.censored.startsWith('well ')).toBe(true);
  });

  it.each(['fuuuuck off', 'sh1t happens', 'ｆｕｃｋ', 'FUCK'])(
    'matches the obfuscated form %p',
    text => {
      expect(filter.check(text).matched).toBe(true);
    },
  );

  it.each(['Scunthorpe', 'an assassin', 'a classic cocktail', 'hello there'])(
    'passes the known false positive %p',
    text => {
      expect(filter.check(text)).toEqual({
        matched: false,
        matches: [],
        censored: text,
      });
    },
  );

  it('applies bundled additions and removals', () => {
    const custom = createContentFilter(
      true,
      buildDataset(
        [{ word: 'frobnicate', patterns: ['frobnicate'] }],
        ['fuck'],
      ),
    );
    expect(custom.check('do not frobnicate').matches).toEqual(['frobnicate']);
    expect(custom.check('fuck').matched).toBe(false);
    expect(custom.check('shit').matched).toBe(true);
  });

  it('short-circuits every check when disabled', () => {
    const disabled = createContentFilter(false);
    expect(disabled.enabled).toBe(false);
    expect(disabled.check('fuck')).toEqual({
      matched: false,
      matches: [],
      censored: 'fuck',
    });
  });

  describe('loadContentFilter', () => {
    afterEach(() => jest.restoreAllMocks());

    const effective = (value: boolean): EffectiveMessaging => ({
      notify: { value: false, editable: true },
      storeAndForward: { mode: 'none', editable: true, visible: true },
      contentFilter: { value, editable: true },
      globalBlock: { value: true, editable: true },
      notifyGatewayUrl: null,
      storeAndForwardPollIntervalSecs: null,
    });

    it('follows the effective messaging setting', async () => {
      const spy = jest.spyOn(messaging, 'getEffectiveMessaging');

      spy.mockResolvedValue(effective(true));
      const on = await loadContentFilter('mainnet');
      expect(spy).toHaveBeenCalledWith('mainnet');
      expect(on.enabled).toBe(true);
      expect(on.check('fuck').matched).toBe(true);

      spy.mockResolvedValue(effective(false));
      const off = await loadContentFilter('mainnet');
      expect(off.enabled).toBe(false);
      expect(off.check('fuck').matched).toBe(false);
    });
  });
});
