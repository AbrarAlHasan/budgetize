/**
 * Introduces Split Orb the first time its tab is opened, by letting the user
 * try it: tap friends in and out of a dinner and watch the orb split. It covers
 * the whole screen and can be opened again from the bottom of the group list.
 * The parts arrive in turn: the question, the whole orb, the friends, then the
 * split. Reanimated and useWeights skip all of it when Reduce Motion is on.
 */
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, useReducedMotion, ZoomIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, G, Path, Text as SvgText } from "react-native-svg";

import { useHue } from "@/components/split/color";
import { OrbIcon, SPLIT_ORB } from "@/components/split/orb-icon";
import { useSettingsStore } from "@/store/settings-store";
import { cn } from "@/utils/cn";
import { currencyDecimals, formatMoney } from "@/utils/split";

// Text on a slice or a filled friend; reads at far more than 4.5:1 on each colour.
const INK = "#0B1B3F";
const PEOPLE = [
  { name: "You", color: "#93C5FD" },
  { name: "Asha", color: "#FDE047" },
  { name: "Ravi", color: "#5EEAD4" },
  { name: "Meera", color: "#FDA4AF" },
  { name: "Sam", color: "#FDBA74" },
];
const BILL = 900;
/** How long the whole orb is on screen before it first splits. */
const FIRST_SPLIT_DELAY = 900;

const rise = (delay: number) => FadeInDown.delay(delay).duration(420).easing(Easing.out(Easing.cubic));

/** Eases the slice weights towards who is in, so the orb is seen to re-split. */
function useWeights(target: number[]) {
  const reduceMotion = useReducedMotion();
  // Starts whole, so the first thing the user sees is the orb splitting.
  const [weights, setWeights] = useState(() => PEOPLE.map((_, index): number => (index === 0 ? 1 : 0)));
  const current = useRef(weights);
  const opening = useRef(true);
  const key = target.join();

  useEffect(() => {
    const goal = key.split(",").map(Number);
    const from = current.current;
    let frame = 0;
    let start: number | null = null;
    const delay = opening.current && !reduceMotion ? FIRST_SPLIT_DELAY : 0;
    const duration = opening.current ? 700 : 450;
    const step = (time: number) => {
      start ??= time + delay;
      if (time < start) {
        frame = requestAnimationFrame(step);
        return;
      }
      const t = reduceMotion ? 1 : Math.min(1, (time - start) / duration);
      if (t === 1) opening.current = false;
      const eased = 1 - (1 - t) ** 3;
      current.current = goal.map((value, index) => from[index] + (value - from[index]) * eased);
      setWeights(current.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key, reduceMotion]);

  return weights;
}

/** A solid orb cut into one slice per person, each pushed slightly outwards. */
function Orb({ size, weights }: { size: number; weights: number[] }) {
  const total = weights.reduce((sum, w) => sum + w, 0);
  const point = (angle: number, radius: number) => `${100 + radius * Math.cos(angle)} ${100 + radius * Math.sin(angle)}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      {weights.map((weight, index) => {
        const share = weight / total;
        if (share < 0.001) return null;
        const person = PEOPLE[index];
        const before = weights.slice(0, index).reduce((sum, w) => sum + w, 0);
        const from = -Math.PI / 2 + (before / total) * Math.PI * 2;
        const sweep = share * Math.PI * 2;
        const middle = from + sweep / 2;
        const push = share > 0.999 ? 0 : 7 * Math.min(1, (1 - share) * 2);
        const label = share > 0.999 ? { x: 100, y: 100 } : { x: 100 + 52 * Math.cos(middle), y: 100 + 52 * Math.sin(middle) };
        return (
          <G key={person.name} x={push * Math.cos(middle)} y={push * Math.sin(middle)}>
            {share > 0.999 ? (
              <Circle cx={100} cy={100} r={90} fill={person.color} />
            ) : (
              <Path d={`M 100 100 L ${point(from, 90)} A 90 90 0 ${sweep > Math.PI ? 1 : 0} 1 ${point(from + sweep, 90)} Z`} fill={person.color} />
            )}
            {share > 0.12 && (
              <SvgText x={label.x} y={label.y + 6} fill={INK} fontSize={17} fontWeight="bold" textAnchor="middle">
                {person.name}
              </SvgText>
            )}
          </G>
        );
      })}
    </Svg>
  );
}

interface IntroProps {
  hasGroups: boolean;
  onNewGroup: () => void;
  onDone: () => void;
}

export function SplitOrbIntro({ visible, ...props }: IntroProps & { visible: boolean }) {
  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={props.onDone}
    >
      <IntroScreen {...props} />
    </Modal>
  );
}

function IntroScreen({ hasGroups, onNewGroup, onDone }: IntroProps) {
  // SafeAreaView measures nothing inside a modal, so the root insets are used.
  const insets = useSafeAreaInsets();
  const hue = useHue();
  const { width, height } = useWindowDimensions();
  const currency = useSettingsStore((state) => state.settings.currency) || "INR";
  const money = (value: number) => formatMoney(Math.round(value * 10 ** currencyDecimals(currency)), currency);
  const [friends, setFriends] = useState([1, 2]);
  const [opening, setOpening] = useState(true);

  const weights = useWeights(PEOPLE.map((_, index) => (index === 0 || friends.includes(index) ? 1 : 0)));
  const each = BILL / (friends.length + 1);
  const owed = each * friends.length;
  // Follows the orb, so the amount counts down as the slices open up.
  const shownEach = BILL / weights.reduce((sum, w) => sum + w, 0);
  const label = friends.length ? "each" : "all yours";
  const names = friends.map((index) => PEOPLE[index].name);
  const result = !friends.length
    ? "Just you, so nobody owes anything."
    : names.length === 1
      ? `${names[0]} pays you back ${money(owed)}`
      : `${names.length} friends pay you back ${money(owed)}`;
  const size = Math.max(180, Math.min(250, width - 100, height * 0.29));

  const toggle = (index: number) => {
    Haptics.selectionAsync().catch(() => {});
    setOpening(false);
    setFriends((now) => (now.includes(index) ? now.filter((i) => i !== index) : [...now, index].sort()));
  };

  return (
    <View className="flex-1" style={{ backgroundColor: hue.page, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <Animated.View entering={FadeIn.delay(100).duration(300)}>
        <View className="min-h-14 flex-row items-center gap-2 px-5">
          <OrbIcon size={24} color={hue.accent} />
          <Text className="flex-1 text-base font-bold text-gray-900 dark:text-white">{SPLIT_ORB.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onDone} className="h-11 w-11 items-center justify-center rounded-full active:opacity-60" style={{ backgroundColor: hue.soft }}>
            <Ionicons name="close" size={22} color={hue.accent} />
          </Pressable>
        </View>
      </Animated.View>

      <ScrollView className="flex-1" contentContainerClassName="grow justify-between px-5 pb-3" showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never">
        <Animated.View entering={rise(150)}>
          <Text accessibilityRole="header" className="text-center text-4xl font-extrabold tracking-tight text-gray-900 dark:text-white">
            Dinner was {money(BILL)}
          </Text>
          <Text className="mt-1 text-center text-lg font-medium text-gray-600 dark:text-gray-300">You paid. Tap who joined you.</Text>
        </Animated.View>

        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="items-center py-3">
          <Animated.View entering={ZoomIn.delay(300).duration(550).easing(Easing.out(Easing.cubic))}>
            <Orb size={size} weights={weights} />
          </Animated.View>
        </View>

        <Animated.View entering={rise(500)}>
          {/* Read out as the settled figure, not each step of the count. */}
          <View accessibilityLiveRegion="polite" accessible accessibilityLabel={`${money(each)} ${label}. ${result}`} className="items-center">
            <Text className={cn("font-extrabold text-gray-900 dark:text-white", money(each).length > 11 ? "text-4xl" : "text-5xl")} style={{ fontVariant: ["tabular-nums"] }}>
              {money(shownEach)}
            </Text>
            <Text className="text-base font-semibold text-gray-600 dark:text-gray-300">{label}</Text>
            <Animated.Text key={result} entering={FadeIn.delay(opening ? 1400 : 0).duration(300)} className="mt-2 text-center text-base font-semibold" style={{ color: hue.accent }}>
              {result}
            </Animated.Text>
          </View>
        </Animated.View>

        <View className="mt-4 flex-row flex-wrap justify-center gap-x-2 gap-y-3">
          {PEOPLE.map((person, index) => {
            const fixed = index === 0;
            const included = fixed || friends.includes(index);
            return (
              <Animated.View key={person.name} entering={rise(600 + index * 70)}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={fixed ? "You, paid for dinner" : person.name}
                  accessibilityState={{ checked: included, disabled: fixed }}
                  disabled={fixed}
                  onPress={() => toggle(index)}
                  className="w-16 items-center active:opacity-70"
                >
                  <View
                    className="h-14 w-14 items-center justify-center rounded-full border-2"
                    style={{ backgroundColor: included ? person.color : "transparent", borderColor: included ? person.color : hue.accent, borderStyle: included ? "solid" : "dashed" }}
                  >
                    <Animated.View key={included ? "in" : "out"} entering={ZoomIn.duration(220)}>
                      {included ? (
                        <Text allowFontScaling={false} className="text-xl font-extrabold" style={{ color: INK }}>{person.name.charAt(0)}</Text>
                      ) : (
                        <Ionicons name="add" size={24} color={hue.accent} />
                      )}
                    </Animated.View>
                  </View>
                  <Text className="mt-1 text-xs font-semibold text-gray-800 dark:text-gray-200">{person.name}</Text>
                </Pressable>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>

      <Animated.View entering={rise(1100)}>
        <View className="px-5 pb-3 pt-1">
          <Text className="mb-3 text-center text-sm leading-5 text-gray-600 dark:text-gray-400">
            Real groups remember who paid, find the fewest payments back and can add your share to your budget.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={hasGroups ? onDone : onNewGroup}
            className="min-h-[56px] flex-row items-center justify-center rounded-full px-5 active:opacity-80"
            style={{ backgroundColor: hue.main }}
          >
            <Text className="text-lg font-bold text-white">{hasGroups ? "Go to my groups" : "Create my first group"}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}
