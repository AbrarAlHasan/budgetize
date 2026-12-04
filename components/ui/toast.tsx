import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  FadeInUp,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { Overlay } from "@/components/ui/overlay";
import { useToastStore, type ToastMessage, type ToastType } from "@/store/toast-store";

const EXIT_DURATION = 180;
const SWIPE_OUT_DURATION = 160;
/** How far, or how fast, a drag has to go to dismiss the toast. */
const SWIPE_X_DISTANCE = 80;
const SWIPE_UP_DISTANCE = 30;
const SWIPE_VELOCITY = 600;

const APPEARANCE: Record<ToastType, { icon: "checkmark-circle" | "alert-circle" | "information-circle"; color: string }> = {
  success: { icon: "checkmark-circle", color: "#10B981" },
  error: { icon: "alert-circle", color: "#EF4444" },
  info: { icon: "information-circle", color: "#3B82F6" },
};

/** Shows the current toast at the top of the screen. Tap or swipe it away. */
export function ToastHost() {
  const current = useToastStore((state) => state.current);
  const insets = useSafeAreaInsets();
  const [isMounted, setIsMounted] = useState(false);

  if (current && !isMounted) {
    setIsMounted(true);
  }

  // The overlay stays until the exit animation has finished
  useEffect(() => {
    if (current) {
      AccessibilityInfo.announceForAccessibility(
        [current.title, current.message].filter(Boolean).join(". "),
      );
      return;
    }
    const timeout = setTimeout(() => setIsMounted(false), EXIT_DURATION + 50);
    return () => clearTimeout(timeout);
  }, [current]);

  if (!isMounted) {
    return null;
  }

  return (
    <Overlay>
      <View style={[styles.container, { top: insets.top + 8 }]} pointerEvents="box-none">
        {current ? (
          <Animated.View
            key={current.id}
            entering={FadeInUp.duration(220)}
            exiting={FadeOutUp.duration(EXIT_DURATION)}
            style={styles.slot}
          >
            <SwipeableToast toast={current} />
          </Animated.View>
        ) : null}
      </View>
    </Overlay>
  );
}

/** A toast that follows the finger and leaves when swiped left, right or up. */
function SwipeableToast({ toast }: { toast: ToastMessage }) {
  const dismiss = useToastStore((state) => state.dismiss);
  const pause = useToastStore((state) => state.pause);
  const resume = useToastStore((state) => state.resume);
  const isDark = useColorScheme().colorScheme === "dark";
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const isLeaving = useSharedValue(false);
  const { id, type, title, message } = toast;

  const pan = Gesture.Pan()
    .onStart(() => {
      scheduleOnRN(pause);
    })
    .onUpdate((event) => {
      // One direction at a time; pulling down only gives a little
      if (Math.abs(event.translationX) > Math.abs(event.translationY)) {
        x.value = event.translationX;
        y.value = 0;
      } else {
        x.value = 0;
        y.value = event.translationY < 0 ? event.translationY : event.translationY * 0.15;
      }
    })
    .onEnd((event) => {
      const flungSideways =
        x.value !== 0 &&
        (Math.abs(x.value) > SWIPE_X_DISTANCE || Math.abs(event.velocityX) > SWIPE_VELOCITY);
      const flungUp =
        y.value < 0 && (y.value < -SWIPE_UP_DISTANCE || event.velocityY < -SWIPE_VELOCITY);

      if (!flungSideways && !flungUp) {
        return;
      }
      isLeaving.value = true;
      const done = () => {
        "worklet";
        scheduleOnRN(dismiss, id);
      };
      if (flungSideways) {
        x.value = withTiming(Math.sign(x.value) * width, { duration: SWIPE_OUT_DURATION }, done);
      } else {
        y.value = withTiming(-200, { duration: SWIPE_OUT_DURATION }, done);
      }
    })
    .onFinalize(() => {
      if (!isLeaving.value) {
        x.value = withSpring(0);
        y.value = withSpring(0);
        scheduleOnRN(resume);
      }
    });

  const tap = Gesture.Tap().onEnd((_event, success) => {
    if (success) {
      scheduleOnRN(dismiss, id);
    }
  });

  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
    opacity: 1 - Math.min(Math.abs(x.value) / width, 1),
  }));

  return (
    // The toast sits outside the app's gesture root, so it needs its own
    <GestureHandlerRootView style={styles.gestureRoot}>
      <GestureDetector gesture={Gesture.Race(pan, tap)}>
        <Animated.View style={dragStyle}>
          <View
            testID={`toast-${type}`}
            accessible
            accessibilityRole="alert"
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={() => dismiss(id)}
            style={[
              styles.toast,
              {
                backgroundColor: isDark ? "#1F2937" : "#FFFFFF",
                borderColor: isDark ? "#374151" : "#E5E7EB",
              },
            ]}
          >
            <Ionicons name={APPEARANCE[type].icon} size={24} color={APPEARANCE[type].color} />
            <View style={styles.text}>
              <Text style={[styles.title, { color: isDark ? "#F3F4F6" : "#111827" }]}>{title}</Text>
              {message ? (
                <Text style={[styles.message, { color: isDark ? "#9CA3AF" : "#4B5563" }]}>
                  {message}
                </Text>
              ) : null}
            </View>
          </View>
        </Animated.View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/**
 * Place inside a React Native `Modal`. Android draws a modal in its own window,
 * above the app's toast; iOS needs nothing extra.
 */
export function ModalToastHost() {
  return Platform.OS === "android" ? <ToastHost /> : null;
}

const styles = StyleSheet.create({
  container: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  slot: { width: "100%", maxWidth: 480 },
  // Gesture roots fill their parent by default; this one only wraps the toast
  gestureRoot: { flex: 0 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 8,
  },
  text: { flex: 1 },
  title: { fontSize: 15, fontWeight: "600" },
  message: { marginTop: 2, fontSize: 13, lineHeight: 18 },
});
