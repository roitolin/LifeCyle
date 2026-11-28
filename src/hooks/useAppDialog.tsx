import { useCallback, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Dialog, Portal, Text, Button } from "react-native-paper";
import { colors } from '@/theme';

type DialogAction = {
  label: string;
  onPress?: () => void | Promise<void>;
  mode?: "text" | "contained" | "outlined";
  pendingLabel?: string;
};

type DialogTone = 'default' | 'success' | 'danger' | 'warning' | 'session';

type DialogConfig = {
  title: string;
  message: string;
  tone?: DialogTone;
  actions?: DialogAction[];
  confirmation?: boolean;
  dismissable?: boolean;
  details?: ReactNode;
};

const toneColors: Record<DialogTone, string> = {
  default: "#b91c1c",
  success: "#166534",
  danger: "#b91c1c",
  warning: "#92400e",
  session: colors.primary,
};

export function useAppDialog(inline = false) {
  const { width, fontScale } = useWindowDimensions();
  const [config, setConfig] = useState<DialogConfig | null>(null);
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const closeDialog = useCallback(() => {
    if (submittingAction) return;
    setConfig(null);
    setActionError('');
  }, [submittingAction]);

  const showDialog = useCallback((nextConfig: DialogConfig) => {
    setSubmittingAction(null);
    setActionError('');
    setConfig({
      tone: "default",
      actions: [{ label: "OK", mode: "contained" }],
      ...nextConfig,
    });
  }, []);

  const dialog = useMemo(
    () => {
      const tone = config?.tone || 'default';
      const isSessionDialog = tone === 'session';
      const isConfirmation = isSessionDialog || config?.confirmation;
      const accentColor = isConfirmation && tone === 'default' ? colors.primary : toneColors[tone];
      const stackButtons = isConfirmation && (
        width < 340 || fontScale > 1.2 ||
        config?.actions?.some(({ label }) => label.length > 15)
      );

      const content = (
        <Dialog
          visible={!!config}
          dismissable={!submittingAction && config?.dismissable !== false}
          onDismiss={closeDialog}
          style={isConfirmation ? confirmationStyles.card : styles.alertCard}
        >
          <Dialog.Title style={isConfirmation ? confirmationStyles.title : { color: accentColor, fontWeight: '800' }}>
            {config?.title}
          </Dialog.Title>
          {isConfirmation ? <View style={confirmationStyles.divider} /> : null}
          <Dialog.Content style={isConfirmation ? styles.confirmationContent : undefined}>
            <Text style={isConfirmation ? confirmationStyles.message : styles.alertMessage}>{config?.message}</Text>
            {config?.details}
            {isSessionDialog && actionError ? (
              <Text
                accessibilityRole="alert"
                style={{
                  marginTop: 14,
                  paddingVertical: 9,
                  paddingHorizontal: 11,
                  borderWidth: 1,
                  borderColor: '#fecaca',
                  borderRadius: 8,
                  backgroundColor: '#fff7f7',
                  color: '#991b1b',
                  fontSize: 12,
                  lineHeight: 18,
                  textAlign: 'left',
                }}
              >
                {actionError}
              </Text>
            ) : null}
          </Dialog.Content>
          <Dialog.Actions style={[
            styles.actions,
            isConfirmation ? styles.confirmationActions : undefined,
            stackButtons ? styles.stackedActions : undefined,
          ]}>
            {(config?.actions || []).map((action) => {
              const isPending = submittingAction === action.label;
              return (
                <Button
                  key={action.label}
                  mode={action.mode || 'text'}
                  buttonColor={action.mode === 'contained' ? accentColor : undefined}
                  textColor={action.mode === 'contained' ? '#fff' : isConfirmation ? colors.primary : accentColor}
                  disabled={Boolean(submittingAction)}
                  loading={isPending}
                  onPress={async () => {
                    if (!isSessionDialog) {
                      closeDialog();
                      await action.onPress?.();
                      return;
                    }
                    if (!action.onPress) {
                      closeDialog();
                      return;
                    }
                    setActionError('');
                    setSubmittingAction(action.label);
                    try {
                      await action.onPress();
                      setConfig(null);
                    } catch {
                      setActionError('Could not log out. Please check your connection and try again.');
                    } finally {
                      setSubmittingAction(null);
                    }
                  }}
                  style={isConfirmation
                    ? [
                        styles.confirmationButton,
                        stackButtons ? styles.stackedButton : styles.rowButton,
                        action.mode === 'outlined' ? styles.outlinedButton : undefined,
                      ]
                    : styles.alertButton}
                  contentStyle={isConfirmation ? styles.buttonContent : undefined}
                  labelStyle={isConfirmation ? styles.buttonLabel : undefined}
                >
                  {isPending ? action.pendingLabel || action.label : action.label}
                </Button>
              );
            })}
          </Dialog.Actions>
        </Dialog>
      );
      return inline ? content : <Portal>{content}</Portal>;
    },
    [actionError, closeDialog, config, fontScale, inline, submittingAction, width]
  );

  return { showDialog, closeDialog, dialog, isOpen: Boolean(config) };
}

export const confirmationStyles = StyleSheet.create({
  card: {
    width: '88%',
    maxWidth: 390,
    alignSelf: 'center',
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d9dfe7',
  },
  title: {
    color: '#22312d',
    fontWeight: '800',
    fontSize: 16,
    textAlign: 'center',
    paddingBottom: 12,
  },
  divider: { height: 1, marginHorizontal: 20, backgroundColor: colors.border },
  message: { color: colors.textMuted, lineHeight: 22, textAlign: 'center' },
});

const styles = StyleSheet.create({
  alertCard: { borderRadius: 22, backgroundColor: '#fffaf9', borderWidth: 1, borderColor: '#fecaca' },
  alertMessage: { color: '#4b5563', lineHeight: 22 },
  alertButton: { borderRadius: 12 },
  confirmationContent: { paddingTop: 18 },
  actions: { paddingHorizontal: 20, paddingBottom: 20, gap: 10 },
  confirmationActions: { justifyContent: 'center' },
  stackedActions: { flexDirection: 'column' },
  confirmationButton: { borderRadius: 8, minWidth: 0 },
  rowButton: { flex: 1, maxWidth: 140 },
  stackedButton: { alignSelf: 'stretch' },
  outlinedButton: { borderColor: '#b8c7c1' },
  buttonContent: { minHeight: 40 },
  buttonLabel: { fontSize: 14, fontWeight: '700' },
});
