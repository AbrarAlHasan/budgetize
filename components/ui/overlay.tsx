import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

/**
 * Draws above the whole app. On iOS this also covers native modals and sheets,
 * without presenting a view controller that could collide with a file picker or
 * another modal opening at the same time.
 */
export function Overlay({ children }: { children: React.ReactNode }) {
  const content = (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {children}
    </View>
  );

  return Platform.OS === "ios" ? <FullWindowOverlay>{content}</FullWindowOverlay> : content;
}
