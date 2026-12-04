import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

import { CardDeck } from "@/components/onboarding/card-preview";
import { EXAMPLES, type Example } from "@/components/onboarding/example-cards";
import { useOnboardingTheme } from "@/components/onboarding/theme";

/** Long enough to read the card and the two lines under it. */
const SHOW_FOR_MS = 4200;

function useScreenReader(): boolean {
  const [isOn, setIsOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setIsOn);
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", setIsOn);
    return () => subscription.remove();
  }, []);
  return isOn;
}

/**
 * The example cards and the words that go with the one in front. Turns by itself
 * until the user takes over by tapping, and never with Reduce Motion or a screen
 * reader on.
 */
export function Showcase() {
  const theme = useOnboardingTheme();
  const reduceMotion = useReducedMotion();
  const screenReader = useScreenReader();
  const [step, setStep] = useState(0);
  const [isManual, setIsManual] = useState(false);
  const active = step % EXAMPLES.length;

  useEffect(() => {
    if (isManual || reduceMotion || screenReader) {
      return;
    }
    const timer = setTimeout(() => setStep((current) => current + 1), SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [step, isManual, reduceMotion, screenReader]);

  const show = (index: number) => {
    setIsManual(true);
    setStep(index);
  };

  return (
    <>
      <View style={styles.hero}>
        <Animated.View entering={FadeInDown.duration(420)}>
          <Pressable accessible={false} onPress={() => show((active + 1) % EXAMPLES.length)}>
            <CardDeck active={active} />
          </Pressable>
        </Animated.View>
        <View style={styles.dots}>
          {EXAMPLES.map((example, index) => (
            <TouchableOpacity
              key={example.id}
              onPress={() => show(index)}
              accessibilityRole="button"
              accessibilityLabel={`Example ${index + 1} of ${EXAMPLES.length}: ${example.headline}`}
              accessibilityState={{ selected: index === active }}
              style={styles.dotTarget}
            >
              <View
                style={[
                  styles.dot,
                  { backgroundColor: index === active ? theme.accent : theme.textMuted },
                  index === active ? styles.dotActive : styles.dotIdle,
                ]}
              />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* The texts lie on top of each other, so the tallest sets the height and nothing jumps. */}
      <View style={styles.words}>
        {EXAMPLES.map((example, index) => (
          <Words key={example.id} example={example} isActive={index === active} />
        ))}
      </View>
    </>
  );
}

function Words({ example, isActive }: { example: Example; isActive: boolean }) {
  const theme = useOnboardingTheme();
  const reduceMotion = useReducedMotion();
  const shown = useSharedValue(isActive ? 1 : 0);

  // The old words fade where they are, then the new ones rise into place.
  useEffect(() => {
    const target = isActive ? 1 : 0;
    if (reduceMotion) {
      shown.set(target);
    } else if (isActive) {
      shown.set(withDelay(220, withTiming(target, { duration: 380 })));
    } else {
      shown.set(withTiming(target, { duration: 200 }));
    }
  }, [isActive, reduceMotion, shown]);

  const style = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: isActive ? (1 - shown.get()) * 12 : 0 }],
  }));

  return (
    <Animated.View
      style={[styles.slide, style]}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? "auto" : "no-hide-descendants"}
    >
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={1.25}
        style={[styles.title, { color: theme.text }]}
      >
        {example.headline}
      </Text>
      <Text maxFontSizeMultiplier={1.6} style={[styles.body, { color: theme.textMuted }]}>
        {example.body}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { flexGrow: 1, justifyContent: "center", paddingTop: 20, paddingBottom: 8 },
  dots: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
  dotTarget: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { height: 8, borderRadius: 4 },
  dotActive: { width: 24 },
  dotIdle: { width: 8, opacity: 0.45 },
  words: { flexDirection: "row" },
  // Full width pulled back by the same amount stacks every slide in one place.
  slide: { width: "100%", marginRight: "-100%" },
  title: { fontSize: 34, lineHeight: 40, fontWeight: "800", letterSpacing: -1 },
  body: { marginTop: 10, fontSize: 17, lineHeight: 25 },
});
