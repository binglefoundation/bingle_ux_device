/**
 * The Terms of Use the app requires acceptance of on first run (issues bingle_ux_rn#35,
 * bingle_ux_rn#110). They belong to the build flavour (bingle_ux_rn#224): scripts/select_network.sh
 * copies the flavour's terms.json to application_terms.json
 * at the project root, which Metro bundles here.
 *
 * Each file mirrors a published page (its `terms_url`); keep the two in step.
 * Increase its `version` only for a change that materially affects users' rights
 * or obligations: the app then re-prompts for acceptance. Editorial fixes keep
 * the version. Never change its `id`, which every stored acceptance records.
 */
export interface TermsSection {
  heading?: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Shown after the bullets. */
  closing?: string[];
}

interface TermsFile {
  /** Which terms these are, so accepting one app's terms never counts as
   * accepting another's, whatever the versions. */
  id: string;
  /** Whether an acceptance stored before records carried an id (bingle_ux_rn#224) was of
   * these terms. */
  accepts_records_without_id?: boolean;
  version: number;
  title: string;
  terms_url: string;
  /** Null when the app has no privacy policy of its own to link. */
  privacy_url: string | null;
  sections: TermsSection[];
}

// A plain require (not an import) so type checking does not depend on the
// gitignored, build-time file existing. With no file the bundle fails to build:
// there is no safe default for what a user is asked to agree to.
const terms: TermsFile = require('../../application_terms.json');

export const TERMS_ID = terms.id;
export const TERMS_ACCEPTS_RECORDS_WITHOUT_ID =
  terms.accepts_records_without_id === true;
export const TERMS_VERSION = terms.version;
export const TERMS_TITLE = terms.title;
/** The published copy. */
export const TERMS_URL = terms.terms_url;
export const PRIVACY_URL = terms.privacy_url;
export const TERMS_SECTIONS = terms.sections;
