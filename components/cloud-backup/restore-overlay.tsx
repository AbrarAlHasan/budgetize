import { useEffect } from "react";
import { ActivityIndicator, BackHandler, StyleSheet, Text, View } from "react-native";

import { useRestoreStore } from "@/store/restore-store";

/**
 * Blocks the app while data is being replaced. A plain view rather than a Modal,
 * so it can never collide with another modal that is already open.
 */
export function RestoreOverlay() {
  const isRestoring = useRestoreStore((state) => state.isRestoring);

  useEffect(() => {
    if (!isRestoring) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => subscription.remove();
  }, [isRestoring]);

  if (!isRestoring) {
    return null;
  }

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <ActivityIndicator size="large" color="#FFFFFF" />
      <Text style={styles.title}>Restoring your data…</Text>
      <Text style={styles.detail}>Please keep the app open.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 1000,
    elevation: 1000,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    backgroundColor: "rgba(0,0,0,0.85)",
  },
  title: { marginTop: 16, color: "#FFFFFF", fontSize: 18, fontWeight: "600" },
  detail: { marginTop: 8, color: "#D1D5DB", fontSize: 14 },
});
