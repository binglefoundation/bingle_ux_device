// Onboarding progress (#89) as a JSON file in the app's state directory, beside the core's state
// file, so an interrupted registration resumes on the next launch.
import RNFS from 'react-native-fs';
import { getStateDir } from '../api/client';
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

export const progressFile = (): ProgressStore => {
  const dir = getStateDir();
  const path = `${dir}/onboarding_progress.json`;
  return {
    read: async () =>
      (await RNFS.exists(path))
        ? parseProgress(await RNFS.readFile(path, 'utf8'))
        : null,
    write: async progress => {
      if (!(await RNFS.exists(dir))) {
        await RNFS.mkdir(dir);
      }
      await RNFS.writeFile(path, JSON.stringify(progress), 'utf8');
    },
    clear: async () => {
      if (await RNFS.exists(path)) {
        await RNFS.unlink(path);
      }
    },
  };
};
