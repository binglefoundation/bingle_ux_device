/**
 * Client-side outbound content filter (issue bingle_ux_rn#32, App Store guideline 1.2).
 *
 * Bingle is serverless and end-to-end encrypted (E2E), so moderation has to
 * happen on-device on the plaintext, before it is encrypted and sent:
 *
 *   compose -> [ContentFilter.check] -> encrypt -> send   (hard block on match)
 *
 * Matching is delegated to `obscenity`, wrapped behind this interface so the
 * library can be swapped. Whether the filter is on is a build-time policy
 * (`content_filter_policy` in the bundled application build config) layered over the user's
 * Settings choice, exactly like the notify / store-and-forward toggles — see
 * messagingSettings.ts.
 *
 * The word list is bundled (obscenity's English preset plus the additions /
 * removals below) and only changes with an app release; there is no runtime
 * fetch.
 */
import {
  DataSet,
  englishDataset,
  englishRecommendedTransformers,
  parseRawPattern,
  RegExpMatcher,
  TextCensor,
} from 'obscenity';

import { getEffectiveMessaging } from './messagingSettings';

export interface ContentFilterResult {
  /** true when the text contains at least one blocked term. */
  matched: boolean;
  /** The canonical blocked words found (deduplicated), e.g. ['fuck']. */
  matches: string[];
  /** The input with each match replaced by grawlix characters. */
  censored: string;
}

export interface ContentFilter {
  /** false short-circuits every check to "no match" (e.g. an EU build). */
  readonly enabled: boolean;
  check(text: string): ContentFilterResult;
}

/** Extra terms to block beyond obscenity's English preset. Each entry is an
 * obscenity pattern source (`[?]` wildcard, `|` word boundary); see
 * https://github.com/jo3-l/obscenity/blob/main/docs/guides/patterns.md. */
export const ADDED_TERMS: ReadonlyArray<{ word: string; patterns: string[] }> =
  [];

/** Preset words to stop blocking (by obscenity's `originalWord`). */
export const REMOVED_WORDS: ReadonlyArray<string> = [];

type Metadata = { originalWord: string };

/** Build the bundled dataset: the English preset adjusted by our lists. */
export function buildDataset(
  added: ReadonlyArray<{ word: string; patterns: string[] }> = ADDED_TERMS,
  removed: ReadonlyArray<string> = REMOVED_WORDS,
): DataSet<Metadata> {
  const removedSet = new Set(removed);
  const dataset = new DataSet<Metadata>()
    .addAll(englishDataset)
    .removePhrasesIf(phrase => {
      const word = phrase.metadata?.originalWord;
      return word !== undefined && removedSet.has(word);
    });
  for (const term of added) {
    dataset.addPhrase(builder => {
      let next = builder.setMetadata({ originalWord: term.word });
      for (const source of term.patterns) {
        next = next.addPattern(parseRawPattern(source));
      }
      return next;
    });
  }
  return dataset;
}

const PASS = (text: string): ContentFilterResult => ({
  matched: false,
  matches: [],
  censored: text,
});

/** Create a filter. Disabled filters never build the matcher. */
export function createContentFilter(
  enabled: boolean,
  dataset: DataSet<Metadata> = buildDataset(),
): ContentFilter {
  if (!enabled) {
    return { enabled: false, check: PASS };
  }
  const matcher = new RegExpMatcher({
    ...dataset.build(),
    ...englishRecommendedTransformers,
  });
  const censor = new TextCensor();
  return {
    enabled: true,
    check(text: string): ContentFilterResult {
      const payloads = matcher.getAllMatches(text, true);
      if (payloads.length === 0) {
        return PASS(text);
      }
      const words = payloads.map(
        p =>
          dataset.getPayloadWithPhraseMetadata(p).phraseMetadata
            ?.originalWord ?? text.slice(p.startIndex, p.endIndex + 1),
      );
      return {
        matched: true,
        matches: Array.from(new Set(words)),
        censored: censor.applyTo(text, payloads),
      };
    },
  };
}

// Building the matcher compiles the whole word list to regexes, so the enabled
// filter is built once and shared.
let enabledFilter: ContentFilter | null = null;
const disabledFilter = createContentFilter(false);

/**
 * The filter in force for a network: the build-time policy applied over the
 * user's persisted choice. Resolved per call so a Settings change applies to
 * the next send without reopening the chat.
 */
export async function loadContentFilter(
  network: string | null,
): Promise<ContentFilter> {
  const messaging = await getEffectiveMessaging(network);
  if (!messaging.contentFilter.value) {
    return disabledFilter;
  }
  if (!enabledFilter) {
    enabledFilter = createContentFilter(true);
  }
  return enabledFilter;
}
