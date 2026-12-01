import { PropsWithChildren } from "react";
import { Provider as PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";

import { AuthProvider, SidebarProvider } from "@/context";
import { theme } from "@/theme";
import { ConfirmationProvider } from "./ConfirmationProvider";
import { NotificationAttentionProvider } from "./NotificationAttentionProvider";

export default function AppProviders({ children }: PropsWithChildren) {
  return (
    <KeyboardProvider>
      <SafeAreaProvider>
        <PaperProvider theme={theme}>
          <SidebarProvider>
            <AuthProvider>
              <NotificationAttentionProvider>
                <ConfirmationProvider>{children}</ConfirmationProvider>
              </NotificationAttentionProvider>
            </AuthProvider>
          </SidebarProvider>
        </PaperProvider>
      </SafeAreaProvider>
    </KeyboardProvider>
  );
}
