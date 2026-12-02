import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { AppState, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState } from "expo-network";
import * as SplashScreen from "expo-splash-screen";
import { colors } from "@/theme";

type Connection = "checking" | "offline" | "online";

function isOffline(state: NetworkState) {
  return state.isConnected === false || state.isInternetReachable === false;
}

export default function StartupConnectionGate({ children }: PropsWithChildren) {
  const [{ connection, started }, setNetwork] = useState<{ connection: Connection; started: boolean }>({
    connection: "checking",
    started: false,
  });
  const [dismissed, setDismissed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const checkSequence = useRef(0);

  const reportNetwork = useCallback((state: NetworkState) => {
    const offline = isOffline(state);
    setNetwork(current => ({
      connection: offline ? "offline" : "online",
      started: current.started || !offline,
    }));
    if (!offline) {
      setDismissed(false);
    }
    setRetrying(false);
  }, []);

  const check = useCallback(async () => {
    const request = ++checkSequence.current;
    setRetrying(true);
    try {
      const state = await getNetworkStateAsync();
      if (request === checkSequence.current) reportNetwork(state);
    } catch {
      if (request !== checkSequence.current) return;
      setNetwork(current => current.connection === "checking" ? { connection: "online", started: true } : current);
      setRetrying(false);
    }
  }, [reportNetwork]);

  useEffect(() => {
    const network = addNetworkStateListener(state => {
      checkSequence.current += 1;
      reportNetwork(state);
    });
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") void check();
    });
    void check();
    return () => {
      checkSequence.current += 1;
      network.remove();
      foreground.remove();
    };
  }, [check, reportNetwork]);

  if (started) {
    return (
      <View style={styles.app}>
        {children}
        <Modal
          visible={connection === "offline" && !dismissed}
          transparent
          onRequestClose={() => setDismissed(true)}
        >
          <View style={styles.overlay}>
            <View style={styles.dialog} accessibilityViewIsModal>
              <Text style={styles.dialogTitle} accessibilityRole="header">No internet connection</Text>
              <Text style={styles.dialogBody}>Connect to Wi-Fi or mobile data to continue.</Text>
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  style={styles.close}
                  onPress={() => setDismissed(true)}
                >
                  <Text style={styles.closeText}>Close</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ busy: retrying, disabled: retrying }}
                  disabled={retrying}
                  style={({ pressed }) => [styles.button, styles.retryButton, pressed && styles.buttonPressed]}
                  onPress={() => void check()}
                >
                  <Text style={styles.buttonText}>{retrying ? "Checking…" : "Try again"}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  }
  if (connection === "checking") return <View style={styles.screen} />;

  return (
    <View style={styles.screen} onLayout={() => void SplashScreen.hideAsync().catch(() => undefined)}>
      <View style={styles.content}>
        <View style={styles.icon} accessible={false} importantForAccessibility="no">
          <Ionicons name="cloud-offline-outline" size={32} color={colors.primary} />
        </View>
        <Text style={styles.title} accessibilityRole="header">No internet connection</Text>
        <Text style={styles.body}>Connect to Wi-Fi or mobile data to open LifeCycle.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: retrying, disabled: retrying }}
          disabled={retrying}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
          onPress={() => void check()}
        >
          <Text style={styles.buttonText}>{retrying ? "Checking…" : "Try again"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1 },
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "rgba(26,40,35,0.45)" },
  dialog: { width: "100%", maxWidth: 370, padding: 20, borderRadius: 10, backgroundColor: colors.surface },
  dialogTitle: { color: colors.text, fontSize: 19, fontWeight: "700" },
  dialogBody: { color: colors.textMuted, marginTop: 8, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 8, marginTop: 18 },
  close: { minHeight: 44, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  closeText: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  retryButton: { marginTop: 0 },
  screen: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, backgroundColor: colors.surfaceWarm },
  content: { width: "100%", maxWidth: 360, alignItems: "center", gap: 12 },
  icon: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.surfaceMuted, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 23, fontWeight: "700", color: colors.text, textAlign: "center" },
  body: { color: colors.textMuted, lineHeight: 21, fontSize: 15, textAlign: "center" },
  button: { backgroundColor: colors.primary, minHeight: 44, minWidth: 116, borderRadius: 8, paddingHorizontal: 18, justifyContent: "center", alignItems: "center", marginTop: 8 },
  buttonPressed: { backgroundColor: colors.primaryDark },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
