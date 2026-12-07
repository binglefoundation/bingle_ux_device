/**
 * Terms of Use acceptance (issue bingle_ux_rn#35, App Store guideline 1.2).
 *
 * When the build's `eula_policy` is on, the app is unusable until the user has
 * accepted the bundled terms version (src/legal/terms.ts); a higher bundled
 * version, or different terms (bingle_ux_rn#224), re-prompts. Acceptance is per device, not per network or identity,
 * and lives next to the identity state.
 */
import RNFS from 'react-native-fs';

import { loadApplicationBuildConfig } from './applicationBuildConfig';
import { getStateDir } from './client';
import {
  TERMS_ACCEPTS_RECORDS_WITHOUT_ID,
  TERMS_ID,
  TERMS_VERSION,
} from '../legal/terms';

export interface TermsAcceptance {
  version: number;
  acceptedAt: number;
}

function acceptancePath(): string {
  return `${getStateDir()}/terms_acceptance.json`;
}

// Whether a stored acceptance was of the bundled terms, whatever its version.
// Records from before bingle_ux_rn#224 have no id; only one app's terms claim those.
function isForBundledTerms(id: unknown): boolean {
  return id === undefined ? TERMS_ACCEPTS_RECORDS_WITHOUT_ID : id === TERMS_ID;
}

/** The stored acceptance of the bundled terms (of any version), or null. */
export async function loadTermsAcceptance(): Promise<TermsAcceptance | null> {
  const path = acceptancePath();
  try {
    if (!(await RNFS.exists(path))) {
      return null;
    }
    const parsed = JSON.parse(await RNFS.readFile(path, 'utf8'));
    if (
      parsed &&
      typeof parsed.version === 'number' &&
      typeof parsed.acceptedAt === 'number' &&
      isForBundledTerms(parsed.id)
    ) {
      return { version: parsed.version, acceptedAt: parsed.acceptedAt };
    }
  } catch (e) {
    // An unreadable record means the user is asked again, never let through.
    console.warn('Failed to read terms acceptance:', e);
  }
  return null;
}

export async function saveTermsAcceptance(
  version: number = TERMS_VERSION,
  now: number = Date.now(),
): Promise<void> {
  // First run reaches this before the engine has created the state directory.
  await RNFS.mkdir(getStateDir());
  await RNFS.writeFile(
    acceptancePath(),
    JSON.stringify({ id: TERMS_ID, version, acceptedAt: now }),
    'utf8',
  );
}

/** Whether the user must accept the bundled terms before using the app. */
export async function termsAcceptanceRequired(): Promise<boolean> {
  const config = await loadApplicationBuildConfig();
  const policyOn =
    config.eulaPolicy === 'On' || config.eulaPolicy === 'DefaultOn';
  if (!policyOn) {
    return false;
  }
  const accepted = await loadTermsAcceptance();
  return accepted === null || accepted.version < TERMS_VERSION;
}
