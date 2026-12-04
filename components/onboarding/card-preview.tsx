import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { EXAMPLES, type Example } from "@/components/onboarding/example-cards";
import { useSettingsStore } from "@/store/settings-store";
import { getCurrencySymbol } from "@/utils/currencies";

const TURN_MS = 600;

/** Where a card rests, from the front of the deck to the back. */
const PLACES = [0, 1, 2];
const LIFT = [0, -28, -53];
const SCALE = [1, 0.92, 0.85];
const TILT = [0, 2, -3];

/**
 * A deck of example cards with `active` in front. On a change each card makes one
 * movement: the front card slips down out of sight and fades back in at its new
 * place, while the others step forward. Decorative, so text scaling and screen
 * readers skip it; the headline under it says the same in words.
 */
export function CardDeck({ active }: { active: number }) {
  return (
    <View
      style={styles.stage}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {EXAMPLES.map((example, index) => (
        <DeckCard
          key={example.id}
          example={example}
          place={(index - active + EXAMPLES.length) % EXAMPLES.length}
        />
      ))}
    </View>
  );
}

function DeckCard({ example, place }: { example: Example; place: number }) {
  const reduceMotion = useReducedMotion();
  const from = useSharedValue(place);
  const to = useSharedValue(place);
  /** 0 to 1 through the current movement. */
  const done = useSharedValue(1);

  useEffect(() => {
    if (to.get() === place) {
      return;
    }
    from.set(to.get());
    to.set(place);
    if (reduceMotion) {
      done.set(1);
      return;
    }
    done.set(0);
    done.set(withTiming(1, { duration: TURN_MS, easing: Easing.inOut(Easing.quad) }));
  }, [place, reduceMotion, from, to, done]);

  const cardStyle = useAnimatedStyle(() => {
    const start = from.get();
    const end = to.get();
    const t = done.get();

    if (start === 0 && end !== 0) {
      // Leaving the front. It moves to its new place only while it cannot be seen.
      const gone = t >= 0.5;
      const order = gone ? (2 - end) * 100 + 100 : 400;
      return {
        zIndex: order,
        elevation: order / 50,
        opacity: gone ? (t - 0.5) * 2 : 1 - t * 2,
        transform: [
          { translateY: gone ? LIFT[end] : t * 96 },
          { scale: gone ? SCALE[end] : 1 - t * 0.12 },
          { rotate: `${gone ? TILT[end] : 0}deg` },
        ],
      };
    }

    const at = start + (end - start) * t;
    const order = Math.round((3 - at) * 100);
    return {
      zIndex: order,
      elevation: order / 50,
      opacity: 1,
      transform: [
        { translateY: interpolate(at, PLACES, LIFT) },
        { scale: interpolate(at, PLACES, SCALE) },
        { rotate: `${interpolate(at, PLACES, TILT)}deg` },
      ],
    };
  });

  // Only the front card shows its figures. A new one fills in once the old is mostly gone.
  const contentStyle = useAnimatedStyle(() => {
    const t = done.get();
    if (to.get() === 0) {
      return { opacity: from.get() === 0 ? 1 : Math.max(0, (t - 0.3) / 0.7) };
    }
    return { opacity: from.get() === 0 && t < 0.5 ? 1 : 0 };
  });

  return (
    <Animated.View style={[styles.slot, cardStyle]}>
      <LinearGradient
        colors={example.card.colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <Animated.View style={[styles.content, contentStyle]}>
          <CardFace card={example.card} />
        </Animated.View>
      </LinearGradient>
    </Animated.View>
  );
}

function CardFace({ card }: { card: Example["card"] }) {
  const currency = useSettingsStore((state) => state.settings.currency);
  const symbol = getCurrencySymbol(currency);

  return (
    <>
      <View style={styles.row}>
        <Text allowFontScaling={false} style={styles.name}>
          {card.label}
        </Text>
        <View style={styles.badge}>
          <Text allowFontScaling={false} style={styles.badgeText}>
            Example
          </Text>
        </View>
      </View>
      <Text allowFontScaling={false} style={styles.total}>
        {symbol}
        {card.total}
      </Text>
      {card.kind === "months" ? (
        <View style={styles.chart}>
          {card.months.map((month, index) => (
            <View key={month.name} style={styles.column}>
              <Text allowFontScaling={false} style={styles.value}>
                {month.value}
              </Text>
              <View
                style={[
                  styles.bar,
                  { height: ((month.share ?? 0) / 100) * BAR_HEIGHT },
                  // The newest month is the solid one.
                  index < card.months.length - 1 && styles.barEarlier,
                ]}
              />
              <Text allowFontScaling={false} style={styles.label}>
                {month.name}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.lines}>
          {card.lines.map((line) => (
            <View key={line.name} style={styles.line}>
              <View style={styles.row}>
                <Text allowFontScaling={false} style={styles.label}>
                  {line.name}
                </Text>
                <Text allowFontScaling={false} style={styles.value}>
                  {symbol}
                  {line.value}
                </Text>
              </View>
              {line.share ? (
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${line.share}%` }]} />
                </View>
              ) : (
                <View style={styles.rule} />
              )}
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const ON_CARD = "#FFFFFF";
const BAR_HEIGHT = 48;

const styles = StyleSheet.create({
  stage: { width: "100%", maxWidth: 360, alignSelf: "center", height: 242 },
  slot: {
    position: "absolute",
    top: 38,
    left: 0,
    right: 0,
    borderRadius: 22,
    shadowColor: "#0B1B4D",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
  },
  card: { height: 204, borderRadius: 22, padding: 18 },
  content: { flex: 1, justifyContent: "space-between" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  name: { color: ON_CARD, fontSize: 15, fontWeight: "700" },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  badgeText: { color: ON_CARD, fontSize: 11, fontWeight: "600" },
  total: {
    color: ON_CARD,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.8,
    fontVariant: ["tabular-nums"],
  },
  lines: { gap: 8 },
  line: { gap: 4 },
  label: { color: ON_CARD, fontSize: 12, fontWeight: "500" },
  value: { color: ON_CARD, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 5, borderRadius: 3, backgroundColor: "rgba(0,0,0,0.22)" },
  fill: { height: 5, borderRadius: 3, backgroundColor: ON_CARD },
  rule: { height: 5, borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 14 },
  column: { flex: 1, alignItems: "center", gap: 4 },
  bar: { alignSelf: "stretch", borderRadius: 6, backgroundColor: ON_CARD },
  barEarlier: { backgroundColor: "rgba(255,255,255,0.45)" },
});
