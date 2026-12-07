/**
 * The IP family setting (issue bingle_ux_rn#208): which address families the native node
 * uses, `auto` (dual-stack), `v4` or `v6` (bingle_rust #494).
 *
 * Like the messaging settings (src/api/messagingSettings.ts), the effective
 * value is the build-time config applied over the user's choice: the build's
 * `ip_family` when its `ip_family_control` is `hide` (the App Store build, App
 * Store guideline 2.5.19: no hidden features), otherwise the user's saved
 * choice, defaulting to the build's value.
 *
 * The choice is kept per network, as the messaging preferences are, but in a
 * plain file in device_only/ rather than an app record in the state file: the
 * engine binds its socket once, at start, so the value is needed before the
 * engine has loaded the state file. It describes this device's network, so it
 * is not backed up either (bingle_ux_rn#143).
 */
import RNFS from 'react-native-fs';

import {
  ControlVisibility,
  IpFamily,
  isIpFamily,
  loadApplicationBuildConfig,
} from './applicationBuildConfig';
import { networkFileSuffix } from './client';
import { deviceFilePath } from './deviceStorage';

export type { IpFamily };

/** The IP family setting after the build config has been applied. */
export interface EffectiveIpFamily {
  value: IpFamily;
  /** false when the build hides the control: the build's value applies. */
  visible: boolean;
}

const choiceFile = (network: string | null) =>
  deviceFilePath(`ip_family_${networkFileSuffix(network)}.json`);

/** Apply the build config over the user's choice. A hidden control leaves the
 * user no way to see or change the setting, so a saved choice is ignored. */
export function resolveIpFamily(
  buildValue: IpFamily,
  control: ControlVisibility,
  saved: IpFamily | undefined,
): EffectiveIpFamily {
  if (control === 'hide') {
    return { value: buildValue, visible: false };
  }
  return { value: saved ?? buildValue, visible: true };
}

/** The user's saved choice for `network`, or undefined when there is none or
 * it can't be read. */
export async function loadSavedIpFamily(
  network: string | null,
): Promise<IpFamily | undefined> {
  try {
    const path = await choiceFile(network);
    if (!(await RNFS.exists(path))) {
      return undefined;
    }
    const parsed = JSON.parse(await RNFS.readFile(path, 'utf8'));
    return isIpFamily(parsed?.ipFamily) ? parsed.ipFamily : undefined;
  } catch (e) {
    // A missing or corrupt file must not block start-up; use the build value.
    console.warn('Failed to read the IP family setting:', e);
    return undefined;
  }
}

/** Saves the user's choice for `network`; the engine uses it from the next
 * start. */
export async function saveIpFamily(
  network: string | null,
  value: IpFamily,
): Promise<void> {
  await RNFS.writeFile(
    await choiceFile(network),
    JSON.stringify({ ipFamily: value }),
    'utf8',
  );
}

/** The effective IP family for `network`: what the engine is started with,
 * and whether Settings shows the control. */
export async function getEffectiveIpFamily(
  network: string | null,
): Promise<EffectiveIpFamily> {
  const buildConfig = await loadApplicationBuildConfig();
  const saved =
    buildConfig.ipFamilyControl === 'show'
      ? await loadSavedIpFamily(network)
      : undefined;
  return resolveIpFamily(
    buildConfig.ipFamily,
    buildConfig.ipFamilyControl,
    saved,
  );
}
