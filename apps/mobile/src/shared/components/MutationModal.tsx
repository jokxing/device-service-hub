import type { PropsWithChildren } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ActionButton from "./ActionButton";
import { colors, fontSizes, lineHeights, spacing, radii } from "../theme";

export default function MutationModal({
  title,
  submitText,
  pending,
  error,
  onSubmit,
  onClose,
  children,
  submitDisabled = false,
}: PropsWithChildren<{
  title: string;
  submitText: string;
  pending: boolean;
  error: string;
  onSubmit: () => void;
  onClose: () => void;
  submitDisabled?: boolean;
}>) {
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width / fontScale < 480;
  const cancelButton = (
    <ActionButton
      title="取消"
      secondary
      fill={!stackActions}
      disabled={pending}
      onPress={onClose}
    />
  );
  const submitButton = (
    <ActionButton
      title={submitText}
      fill={!stackActions}
      pending={pending}
      disabled={submitDisabled}
      onPress={onSubmit}
    />
  );
  return (
    <Modal
      transparent
      animationType="fade"
      visible
      onRequestClose={() => {
        if (!pending) onClose();
      }}
    >
      <SafeAreaView style={styles.overlay}>
        <View accessibilityViewIsModal style={styles.panel}>
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text accessibilityRole="header" style={styles.title}>
              {title}
            </Text>
            {children}
          </ScrollView>
          <View style={styles.actions}>
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <View
              style={[styles.actionRow, stackActions && styles.stackedActions]}
            >
              {stackActions ? submitButton : cancelButton}
              {stackActions ? cancelButton : submitButton}
            </View>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    padding: spacing.lg,
    justifyContent: "center",
    alignItems: "center",
  },
  panel: {
    width: "100%",
    maxWidth: 640,
    maxHeight: "100%",
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    overflow: "hidden",
  },
  body: { flexGrow: 0, flexShrink: 1 },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  actions: {
    flexShrink: 0,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  stackedActions: { flexDirection: "column" },
  title: { color: colors.text, fontSize: fontSizes.section, fontWeight: "600" },
  error: {
    color: colors.danger,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.body,
  },
});
