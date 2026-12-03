import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export type FileState = "waiting" | "copying" | "copied" | "broken";

export type RouteStatus = "ready" | "working" | "done" | "stopped";

const BLUE = "#1D4ED8";

/**
 * Where backups were and where they go now, with one tile per file travelling
 * between the two. Decorative: the screen says the same in text.
 */
export function MoveRoute({ files, status }: { files: FileState[]; status: RouteStatus }) {
  return (
    <View
      style={styles.route}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Place when="Before" name="Our server">
        <View style={[styles.tile, styles.server]}>
          <Ionicons name="server-outline" size={28} color="#FFFFFF" />
        </View>
      </Place>

      <View style={styles.track}>
        <View style={styles.rail} />
        {status === "stopped" ? (
          <Animated.View entering={ZoomIn.duration(220)} style={styles.stop}>
            <Ionicons name="pause" size={18} color="#78350F" />
          </Animated.View>
        ) : (
          <View style={styles.files}>
            {files.map((state, index) => (
              <File key={index} state={state} />
            ))}
          </View>
        )}
      </View>

      <Place when="Now" name="Your Drive">
        <View style={[styles.tile, styles.drive]}>
          <Ionicons name="logo-google" size={30} color={BLUE} />
        </View>
        {status === "done" ? (
          <Animated.View entering={ZoomIn.delay(160).duration(260)} style={styles.badge}>
            <Ionicons name="checkmark" size={16} color="#FFFFFF" />
          </Animated.View>
        ) : null}
      </Place>
    </View>
  );
}

function Place({
  when,
  name,
  children,
}: {
  when: string;
  name: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.place}>
      <View>{children}</View>
      <Text maxFontSizeMultiplier={1.25} style={styles.when}>
        {when}
      </Text>
      <Text maxFontSizeMultiplier={1.25} style={styles.name}>
        {name}
      </Text>
    </View>
  );
}

const FILE_ICON: Record<Exclude<FileState, "copying">, IconName> = {
  waiting: "document-outline",
  copied: "checkmark",
  broken: "alert",
};

function File({ state }: { state: FileState }) {
  return (
    <View
      style={[
        styles.file,
        state === "waiting" && styles.fileWaiting,
        state === "broken" && styles.fileBroken,
      ]}
    >
      {state === "copying" ? (
        <ActivityIndicator size="small" color={BLUE} />
      ) : (
        <Animated.View key={state} entering={FadeIn.duration(220)}>
          <Ionicons
            name={FILE_ICON[state]}
            size={18}
            color={state === "waiting" ? "#FFFFFF" : state === "broken" ? "#78350F" : BLUE}
          />
        </Animated.View>
      )}
    </View>
  );
}

const TILE = 64;

const styles = StyleSheet.create({
  route: { flexDirection: "row", alignItems: "flex-start" },
  place: { width: 84, alignItems: "center" },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  server: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.8)",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  drive: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#0B1B4D",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 6,
  },
  badge: {
    position: "absolute",
    right: -8,
    bottom: -8,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#047857",
  },
  when: { marginTop: 10, color: "#DBEAFE", fontSize: 12, fontWeight: "600" },
  name: { color: "#FFFFFF", fontSize: 13, fontWeight: "800", textAlign: "center" },
  track: { flex: 1, height: TILE, alignItems: "center", justifyContent: "center" },
  rail: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 0,
    borderTopWidth: 2,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.55)",
  },
  files: { flexDirection: "row", gap: 6 },
  file: {
    width: 28,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  fileWaiting: {
    backgroundColor: "#3B5BDB",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.8)",
  },
  fileBroken: { backgroundColor: "#FCD34D" },
  stop: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FCD34D",
  },
});
