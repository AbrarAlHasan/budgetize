import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import React, { useEffect } from "react";
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";

import { Overlay } from "@/components/ui/overlay";
import { useConfirmStore, type ConfirmOptions } from "@/store/confirm-store";

/** Shows the dialog requested through `confirm()`. */
export function ConfirmDialogHost() {
  const request = useConfirmStore((state) => state.request);
  const cancel = useConfirmStore((state) => state.cancel);

  useEffect(() => {
    if (request) {
      Keyboard.dismiss();
    }
  }, [request]);

  if (!request) {
    return null;
  }

  // Android needs a Modal for the back button; iOS uses the window overlay
  if (Platform.OS === "android") {
    return (
      <Modal visible transparent statusBarTranslucent navigationBarTranslucent onRequestClose={cancel}>
        <Dialog request={request} />
      </Modal>
    );
  }

  return (
    <Overlay>
      <Dialog request={request} />
    </Overlay>
  );
}

function Dialog({ request }: { request: ConfirmOptions }) {
  const accept = useConfirmStore((state) => state.accept);
  const cancel = useConfirmStore((state) => state.cancel);
  const isDark = useColorScheme().colorScheme === "dark";
  const {
    title,
    message,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    destructive = false,
  } = request;
  const accent = destructive ? "#EF4444" : "#3B82F6";

  return (
    <View style={styles.root} accessibilityViewIsModal onAccessibilityEscape={cancel}>
      <Animated.View entering={FadeIn.duration(160)} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessible={false} />
      </Animated.View>

      <Animated.View
        entering={ZoomIn.duration(180).withInitialValues({ transform: [{ scale: 0.94 }] })}
        style={[styles.card, { backgroundColor: isDark ? "#111827" : "#FFFFFF" }, isDark && styles.cardDark]}
      >
        <View style={[styles.icon, { backgroundColor: `${accent}1F` }]}>
          <Ionicons name={destructive ? "warning" : "help-circle"} size={28} color={accent} />
        </View>

        <Text accessibilityRole="header" style={[styles.title, { color: isDark ? "#F3F4F6" : "#111827" }]}>
          {title}
        </Text>

        {message ? (
          <ScrollView style={styles.messageScroll} bounces={false}>
            <Text style={[styles.message, { color: isDark ? "#9CA3AF" : "#4B5563" }]}>{message}</Text>
          </ScrollView>
        ) : null}

        <View style={styles.buttons}>
          <TouchableOpacity
            testID="confirm-dialog-cancel"
            onPress={cancel}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: isDark ? "#1F2937" : "#F3F4F6" }]}
          >
            <Text style={[styles.buttonText, { color: isDark ? "#F3F4F6" : "#111827" }]}>{cancelLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="confirm-dialog-accept"
            onPress={accept}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: accent }]}
          >
            <Text style={[styles.buttonText, styles.acceptText]}>{confirmLabel}</Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.55)" },
  card: {
    width: "100%",
    maxWidth: 380,
    maxHeight: "85%",
    alignItems: "center",
    padding: 24,
    borderRadius: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  cardDark: { borderWidth: StyleSheet.hairlineWidth, borderColor: "#374151" },
  icon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  title: { marginTop: 16, fontSize: 19, fontWeight: "700", textAlign: "center" },
  messageScroll: { flexGrow: 0, flexShrink: 1, alignSelf: "stretch", marginTop: 8 },
  message: { fontSize: 15, lineHeight: 22, textAlign: "center" },
  buttons: { flexDirection: "row", alignSelf: "stretch", gap: 12, marginTop: 24 },
  button: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
  },
  buttonText: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  acceptText: { color: "#FFFFFF" },
});
