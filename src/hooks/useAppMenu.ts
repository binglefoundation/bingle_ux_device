import { useCallback, useState } from 'react';
import { BingleJsi } from 'react-native-bingle-jsi';
import { client, ExportedKey } from '../api/client';

type RestartLabel = 'Restart' | 'Stopping' | 'Starting';

/**
 * Owns the shared header-menu state and actions (Restart / Export Key) used by
 * both the Conversation list and Chat screens. Keeping it in one place avoids
 * duplicating the restart/export logic across screens.
 *
 * @param isKeypairActive whether the keypair is active (menu actions require it)
 * @param onError         called with any error thrown by a menu action
 */
export type AppMenuState = ReturnType<typeof useAppMenu>;

export function useAppMenu(
  isKeypairActive: boolean,
  onError: (error: unknown) => void,
) {
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isRestarting, setIsRestarting] = useState(false);
  const [restartLabel, setRestartLabel] = useState<RestartLabel>('Restart');
  const [isExportingKey, setIsExportingKey] = useState(false);
  const [isExportKeyVisible, setIsExportKeyVisible] = useState(false);
  const [exportedKey, setExportedKey] = useState<ExportedKey | null>(null);

  const isRestartEnabled = isKeypairActive && !isRestarting;
  const isExportKeyEnabled = isKeypairActive && !isExportingKey && !isRestarting;

  const handleRestart = useCallback(async () => {
    if (!isKeypairActive || isRestarting) {
      return;
    }

    try {
      setIsRestarting(true);
      setRestartLabel('Stopping');
      await BingleJsi.stop();
      setRestartLabel('Starting');
      await BingleJsi.start();
      setIsMenuVisible(false);
    } catch (error) {
      onError(error);
    } finally {
      setIsRestarting(false);
      setRestartLabel('Restart');
    }
  }, [isKeypairActive, isRestarting, onError]);

  const handleExportKey = useCallback(async () => {
    if (!isExportKeyEnabled) {
      return;
    }

    try {
      setIsExportingKey(true);
      const keyData = await client.getExportedKey();
      setExportedKey(keyData);
      setIsMenuVisible(false);
      setIsExportKeyVisible(true);
    } catch (error) {
      onError(error);
    } finally {
      setIsExportingKey(false);
    }
  }, [isExportKeyEnabled, onError]);

  return {
    isMenuVisible,
    setIsMenuVisible,
    isRestarting,
    restartLabel,
    isExportingKey,
    isExportKeyVisible,
    setIsExportKeyVisible,
    exportedKey,
    isRestartEnabled,
    isExportKeyEnabled,
    handleRestart,
    handleExportKey,
  };
}
