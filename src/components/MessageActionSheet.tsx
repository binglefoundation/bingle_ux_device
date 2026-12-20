import React from 'react';
import { Modal, Text, TouchableOpacity, View } from 'react-native';
import styles from './MessageActionSheet.scss';

export interface MessageAction {
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

interface MessageActionSheetProps {
  /** The actions to list, or null to hide the sheet. */
  actions: MessageAction[] | null;
  /** Space to keep clear at the bottom, for the gesture or navigation bar. */
  bottomInset: number;
  /** Closes the sheet: Cancel, a tap outside it, or Back. */
  onClose: () => void;
}

/**
 * The long-press menu for a message on Android, as a sheet at the bottom of
 * the screen. Android's Alert shows a title, at most three buttons in a row
 * and no Cancel, so iOS keeps Alert and Android uses this.
 */
const MessageActionSheet: React.FC<MessageActionSheetProps> = ({
  actions,
  bottomInset,
  onClose,
}) => (
  <Modal
    visible={actions !== null}
    transparent
    animationType="fade"
    statusBarTranslucent
    navigationBarTranslucent
    onRequestClose={onClose}
  >
    <TouchableOpacity
      style={styles.backdrop}
      activeOpacity={1}
      onPress={onClose}
      testID="message-actions-backdrop"
    >
      <View style={[styles.sheet, { paddingBottom: bottomInset + 8 }]}>
        <View style={styles.group}>
          {(actions ?? []).map((action, index) => (
            <React.Fragment key={action.label}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <TouchableOpacity
                style={styles.item}
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
                testID={`message-action-${action.label.toLowerCase()}`}
              >
                <Text
                  style={[
                    styles.itemText,
                    action.destructive ? styles.itemDestructive : null,
                  ]}
                >
                  {action.label}
                </Text>
              </TouchableOpacity>
            </React.Fragment>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.group, styles.cancel]}
          onPress={onClose}
          testID="message-action-cancel"
        >
          <Text style={[styles.itemText, styles.cancelText]}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  </Modal>
);

export default MessageActionSheet;
