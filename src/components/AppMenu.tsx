import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import type { AppMenuState } from '../hooks/useAppMenu';
import styles from './AppMenu.scss';

interface AppMenuProps {
  /** Menu state and actions from useAppMenu. */
  menu: AppMenuState;
  /** Distance from the top of the screen to the menu dropdown. */
  topOffset: number;
  /** Prefix for testIDs, e.g. "conversation" or "chat". */
  testIDPrefix: string;
  /** Opens the About screen; the menu closes itself first. */
  onAbout: () => void;
}

/**
 * The shared header dropdown menu (Restart / Export Key) and the Export Key
 * overlay, rendered by both the Conversation list and Chat screens. State and
 * actions live in the useAppMenu hook; this component only renders them.
 */
const AppMenu: React.FC<AppMenuProps> = ({
  menu,
  topOffset,
  testIDPrefix,
  onAbout,
}) => {
  const {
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
  } = menu;

  return (
    <>
      {isMenuVisible && (
        <>
          <TouchableOpacity
            style={styles.menuOverlay}
            activeOpacity={1}
            onPress={() => {
              if (!isRestarting && !isExportingKey) {
                setIsMenuVisible(false);
              }
            }}
          />
          <View style={[styles.menuContainer, { top: topOffset }]}>
            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleRestart}
              disabled={!isRestartEnabled}
              activeOpacity={isRestartEnabled ? 0.7 : 1}
              testID={`${testIDPrefix}-menu-option-restart`}
            >
              <Text
                style={
                  isRestartEnabled || isRestarting
                    ? styles.menuItemText
                    : styles.menuItemDisabledText
                }
              >
                {restartLabel}
              </Text>
            </TouchableOpacity>
            <View style={styles.menuDivider} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={handleExportKey}
              disabled={!isExportKeyEnabled}
              activeOpacity={isExportKeyEnabled ? 0.7 : 1}
              testID={`${testIDPrefix}-menu-option-export-key`}
            >
              <Text
                style={
                  isExportKeyEnabled
                    ? styles.menuItemText
                    : styles.menuItemDisabledText
                }
              >
                Export Key
              </Text>
            </TouchableOpacity>
            <View style={styles.menuDivider} />
            <TouchableOpacity
              style={styles.menuItem}
              onPress={() => {
                if (isRestarting || isExportingKey) {
                  return;
                }
                setIsMenuVisible(false);
                onAbout();
              }}
              testID={`${testIDPrefix}-menu-option-about`}
            >
              <Text style={styles.menuItemText}>About</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {isExportKeyVisible && exportedKey && (
        <TouchableOpacity
          style={styles.exportOverlay}
          activeOpacity={1}
          onPress={() => setIsExportKeyVisible(false)}
          testID={`${testIDPrefix}-export-key-overlay`}
        >
          <View style={styles.exportPage}>
            <Text style={styles.exportTitle}>Export Key</Text>
            <Text style={styles.exportLabel}>ID</Text>
            <Text style={styles.exportValue} selectable>
              {exportedKey.id}
            </Text>
            <Text style={styles.exportLabel}>Passphrase</Text>
            <Text style={styles.exportMnemonic} selectable>
              {exportedKey.passphrase}
            </Text>
            <Text style={styles.exportHint}>Tap anywhere to hide</Text>
          </View>
        </TouchableOpacity>
      )}
    </>
  );
};

export default AppMenu;
