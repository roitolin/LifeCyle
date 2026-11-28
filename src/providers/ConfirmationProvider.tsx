import { createContext, useCallback, useContext, type PropsWithChildren } from 'react';
import { Keyboard } from 'react-native';
import { useAppDialog } from '@/hooks/useAppDialog';

type ConfirmationButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type ShowConfirmation = (title: string, message: string, buttons: ConfirmationButton[]) => void;

const ConfirmationContext = createContext<ShowConfirmation | null>(null);

export function useConfirmationDialog(inline = false) {
  const { showDialog, ...dialog } = useAppDialog(inline);
  const showConfirmation = useCallback<ShowConfirmation>((title, message, buttons) => {
    if (inline) Keyboard.dismiss();
    showDialog({
      title,
      message,
      confirmation: true,
      dismissable: false,
      tone: buttons.some((button) => button.style === 'destructive') ? 'danger' : 'default',
      actions: buttons.map((button) => ({
        label: button.text,
        mode: button.style === 'cancel' ? 'outlined' : 'contained',
        onPress: button.onPress,
      })),
    });
  }, [inline, showDialog]);

  return { showConfirmation, ...dialog };
}

export function useConfirmation() {
  const showConfirmation = useContext(ConfirmationContext);
  if (!showConfirmation) throw new Error('useConfirmation requires ConfirmationProvider');
  return showConfirmation;
}

export function ConfirmationProvider({ children }: PropsWithChildren) {
  const { showConfirmation, dialog } = useConfirmationDialog();

  return (
    <ConfirmationContext.Provider value={showConfirmation}>
      {children}
      {dialog}
    </ConfirmationContext.Provider>
  );
}
