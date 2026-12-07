import React, { useCallback } from 'react';
import {
  GestureResponderEvent,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import type { AppMenuState } from '../hooks/useAppMenu';
import styles from './AppMenu.scss';

interface AppMenuProps {
  /** Menu state and actions from useAppMenu. */
  menu: AppMenuState;
  /** Distance from the top of the screen to the menu dropdown. */
  topOffset: number;
  /** Prefix for testIDs, e.g. "conversation" or "chat". */
  testIDPrefix: string;
  /** Opens the Settings screen; the menu closes itself first. */
  onSettings: () => void;
  /** Opens the About screen; the menu closes itself first. */
  onAbout: () => void;
  /** Blocks the conversation's user (issue bingle_ux_rn#34); omit to hide the item. */
  onBlock?: () => void;
  /** Label for the block item, e.g. "Block bob". */
  blockLabel?: string;
  /** Opens Delete my account (issue bingle_ux_rn#45); omit to hide the item. */
  onDeleteAccount?: () => void;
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
  onSettings,
  onAbout,
  onBlock,
  blockLabel,
  onDeleteAccount,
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

  const handleCopy = useCallback(
    (value: string, event?: GestureResponderEvent) => {
      event?.stopPropagation();
      Clipboard.setString(value);
    },
    [],
  );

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
                onSettings();
              }}
              testID={`${testIDPrefix}-menu-option-settings`}
            >
              <Text style={styles.menuItemText}>Settings</Text>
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
            {onBlock ? (
              <>
                <View style={styles.menuDivider} />
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => {
                    if (isRestarting || isExportingKey) {
                      return;
                    }
                    setIsMenuVisible(false);
                    onBlock();
                  }}
                  testID={`${testIDPrefix}-menu-option-block`}
                >
                  <Text
                    style={[styles.menuItemText, styles.menuItemDestructive]}
                  >
                    {blockLabel ?? 'Block'}
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
            {onDeleteAccount ? (
              <>
                <View style={styles.menuDivider} />
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => {
                    if (isRestarting || isExportingKey) {
                      return;
                    }
                    setIsMenuVisible(false);
                    onDeleteAccount();
                  }}
                  testID={`${testIDPrefix}-menu-option-delete-account`}
                >
                  <Text
                    style={[styles.menuItemText, styles.menuItemDestructive]}
                  >
                    Delete my account
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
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
            <View style={styles.exportValueRow}>
              <Text
                style={[styles.exportValue, styles.exportValueFlex]}
                selectable
              >
                {exportedKey.id}
              </Text>
              <TouchableOpacity
                style={styles.exportCopyButton}
                onPress={event => handleCopy(exportedKey.id, event)}
                testID={`${testIDPrefix}-export-key-copy-id`}
              >
                <Text style={styles.exportCopyText}>Copy</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.exportLabel}>Passphrase</Text>
            <View style={styles.exportValueRow}>
              <Text
                style={[styles.exportMnemonic, styles.exportValueFlex]}
                selectable
              >
                {exportedKey.passphrase}
              </Text>
              <TouchableOpacity
                style={styles.exportCopyButton}
                onPress={event => handleCopy(exportedKey.passphrase, event)}
                testID={`${testIDPrefix}-export-key-copy-passphrase`}
              >
                <Text style={styles.exportCopyText}>Copy</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.exportHint}>Tap anywhere to hide</Text>
          </View>
        </TouchableOpacity>
      )}
    </>
  );
};

export default AppMenu;
