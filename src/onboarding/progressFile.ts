// Onboarding progress (bingle_ux_rn#89) as a JSON file in the app's state directory, beside the core's state
// file, so an interrupted registration resumes on the next launch. It is kept per network, like the
// core's state (bingle_ux_rn#134), so a build on one network never resumes another network's registration.
import RNFS from 'react-native-fs';
import { client, networkFileSuffix } from '../api/client';
import { deviceFilePath } from '../api/deviceStorage';
import type { OnboardingProgress, ProgressStore } from './ports';

const parseProgress = (text: string): OnboardingProgress | null => {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) {
      return null;
    }
    const progress = value as Record<string, unknown>;
    if (
      typeof progress.address !== 'string' ||
      typeof progress.handle !== 'string' ||
      typeof progress.beta !== 'boolean'
    ) {
      return null;
    }
    return value as OnboardingProgress;
  } catch {
    return null;
  }
};

// The shared file used before progress was kept per network. It can't be attributed to a
// network, so it is removed rather than migrated: at most one interrupted registration restarts.
const LEGACY_FILE = 'onboarding_progress.json';

export const progressFile = (
  network: () => Promise<string | null> = () => client.getNetwork(),
): ProgressStore => {
  let resolved: Promise<string> | null = null;
  // Kept in device_only/: progress belongs to this device's registration, so it
  // is never backed up (bingle_ux_rn#143).
  const pathOf = (): Promise<string> => {
    resolved ??= (async () => {
      const legacy = await deviceFilePath(LEGACY_FILE);
      if (await RNFS.exists(legacy)) {
        await RNFS.unlink(legacy);
      }
      return deviceFilePath(
        `onboarding_progress_${networkFileSuffix(await network())}.json`,
      );
    })().catch(error => {
      resolved = null;
      throw error;
    });
    return resolved;
  };
  return {
    read: async () => {
      const path = await pathOf();
      return (await RNFS.exists(path))
        ? parseProgress(await RNFS.readFile(path, 'utf8'))
        : null;
    },
    write: async progress => {
      await RNFS.writeFile(await pathOf(), JSON.stringify(progress), 'utf8');
    },
    clear: async () => {
      const path = await pathOf();
      if (await RNFS.exists(path)) {
        await RNFS.unlink(path);
      }
    },
  };
};
