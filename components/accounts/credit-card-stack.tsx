import { DecryptedAccount } from "@/db/schema/types";
import { useAccountMonthlyData } from "@/hooks/queries/use-account-monthly-data";
import { useAccountOverview } from "@/hooks/queries/use-account-summary";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Dimensions,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const CARD_WIDTH = SCREEN_WIDTH - 40;
const CARD_HEIGHT = 220;
const CARD_OFFSET = 20; // Vertical offset between stacked cards
const MAX_VISIBLE_CARDS = 3;
const DEPTH_SCALE = 0.05; // How much smaller each card behind is
const DEPTH_SHADE = 0.12; // How much darker each card behind is
// The leaving card has to clear the whole deck before it can drop behind it
const LIFT = CARD_HEIGHT + 8;
// Drag distance for a full cycle, chosen so the card stays under the finger
const DRAG_DISTANCE = LIFT * Math.PI;
const MAX_DRAG_PROGRESS = 0.45; // Stop short of the point where the card goes behind
const COMMIT_PROGRESS = 0.14;
const COMMIT_VELOCITY = 600;

const wrap = (value: number, length: number) => {
  "worklet";
  return ((value % length) + length) % length;
};

interface CreditCardStackProps {
  accounts: DecryptedAccount[];
  onCurrentAccountChange?: (accountId: number) => void; // Callback when current account changes
}

// Colorful gradient colors for different account types
const getCardGradient = (
  type: DecryptedAccount["type"],
  index: number,
): [string, string] => {
  const gradients = {
    debit: [
      ["#667eea", "#764ba2"] as [string, string], // Purple gradient
      ["#f093fb", "#f5576c"] as [string, string], // Pink gradient
      ["#4facfe", "#00f2fe"] as [string, string], // Blue gradient
    ],
    credit: [
      ["#fa709a", "#fee140"] as [string, string], // Pink to yellow
      ["#30cfd0", "#330867"] as [string, string], // Cyan to purple
      ["#a8edea", "#fed6e3"] as [string, string], // Light blue to pink
    ],
    borrowed: [
      ["#ff9a9e", "#fecfef"] as [string, string], // Pink to light pink
      ["#ffecd2", "#fcb69f"] as [string, string], // Peach gradient
      ["#ff6e7f", "#bfe9ff"] as [string, string], // Red to blue
    ],
    lent: [
      ["#a1c4fd", "#c2e9fb"] as [string, string], // Light blue gradient
      ["#d299c2", "#fef9d7"] as [string, string], // Purple to yellow
      ["#89f7fe", "#66a6ff"] as [string, string], // Cyan to blue
    ],
  };

  const typeGradients = gradients[type] || gradients.debit;
  return typeGradients[index % typeGradients.length];
};

export function CreditCardStack({
  accounts,
  onCurrentAccountChange,
}: CreditCardStackProps) {
  const count = accounts?.length ?? 0;
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentIdRef = useRef<number | undefined>(undefined);

  // How many cards have been cycled through. It only moves forward and is never
  // reset after a swipe, so every card's place follows from this one value
  const position = useSharedValue(0);
  const startPosition = useSharedValue(0);
  const isSettling = useSharedValue(false);
  const isDragging = useSharedValue(false);

  // Keep the same account in front when the list is refetched or edited
  useEffect(() => {
    if (!accounts?.length) return;
    const found = accounts.findIndex((a) => a.id === currentIdRef.current);
    const index = Math.max(found, 0);
    if (wrap(Math.round(position.get()), accounts.length) !== index) {
      position.set(index);
      isSettling.set(false);
    }
    setCurrentIndex(index);
  }, [accounts, position, isSettling]);

  const currentId = accounts?.[currentIndex]?.id;

  useEffect(() => {
    if (currentId === undefined) return;
    currentIdRef.current = currentId;
    onCurrentAccountChange?.(currentId);
  }, [currentId, onCurrentAccountChange]);

  if (!accounts || count === 0) {
    return null;
  }

  const canSwipe = count > 1;

  const panGesture = Gesture.Pan()
    .enabled(canSwipe)
    // Only claim upward swipes, so taps and downward scrolling still work
    .activeOffsetY(-10)
    .failOffsetY(10)
    .failOffsetX([-20, 20])
    .onStart(() => {
      isDragging.set(!isSettling.get());
      if (isDragging.get()) {
        startPosition.set(Math.round(position.get()));
      }
    })
    .onUpdate((event) => {
      if (!isDragging.get()) return;
      const progress = Math.min(
        Math.max(-event.translationY / DRAG_DISTANCE, 0),
        MAX_DRAG_PROGRESS,
      );
      position.set(startPosition.get() + progress);
    })
    .onEnd((event, success) => {
      if (!isDragging.get()) return;
      isDragging.set(false);

      const progress = position.get() - startPosition.get();
      const commit =
        success &&
        (progress > COMMIT_PROGRESS || event.velocityY < -COMMIT_VELOCITY);
      const target = startPosition.get() + (commit ? 1 : 0);

      isSettling.set(commit);
      if (commit) {
        scheduleOnRN(setCurrentIndex, wrap(target, count));
      }

      position.set(
        withSpring(
          target,
          {
            duration: commit ? 550 : 350,
            dampingRatio: 1,
            // Carry the speed of the finger into the animation
            velocity: Math.min(
              Math.max(-event.velocityY / DRAG_DISTANCE, -3),
              3,
            ),
            // Overshooting a whole number would send the wrong card to the back
            overshootClamping: true,
          },
          () => {
            isSettling.set(false);
          },
        ),
      );
    });

  return (
    <GestureHandlerRootView style={styles.container}>
      <GestureDetector gesture={panGesture}>
        <View style={styles.stackContainer}>
          {accounts.map((account, index) => {
            const depth = wrap(index - currentIndex, count);
            // Mount the visible cards, the next one in line and the one leaving
            if (depth > MAX_VISIBLE_CARDS && depth !== count - 1) return null;

            return (
              <StackCard
                key={account.id}
                index={index}
                count={count}
                position={position}
                isFront={depth === 0}
              >
                <CreditCard
                  account={account}
                  gradient={getCardGradient(account.type, index)}
                  canSwipe={canSwipe}
                  isFront={depth === 0}
                />
              </StackCard>
            );
          })}
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

interface StackCardProps {
  index: number;
  count: number;
  position: SharedValue<number>;
  isFront: boolean;
  children: React.ReactNode;
}

function StackCard({
  index,
  count,
  position,
  isFront,
  children,
}: StackCardProps) {
  const cardStyle = useAnimatedStyle(() => {
    // 0 is the front of the deck, count - 1 is the very back
    const depth = wrap(index - position.get(), count);
    const lastVisible = MAX_VISIBLE_CARDS - 1;

    if (depth > count - 1) {
      // Leaving the front: arc up over the deck, then drop in at the back
      const progress = count - depth;
      const backDepth = Math.min(count - 1, lastVisible);
      return {
        zIndex: progress < 0.5 ? 2000 : 0,
        opacity:
          count > MAX_VISIBLE_CARDS
            ? interpolate(progress, [0.75, 1], [1, 0], Extrapolation.CLAMP)
            : 1,
        transform: [
          {
            translateY:
              progress * backDepth * CARD_OFFSET -
              Math.sin(progress * Math.PI) * LIFT,
          },
          { scale: 1 - progress * backDepth * DEPTH_SCALE },
        ],
      };
    }

    const visibleDepth = Math.min(depth, lastVisible);
    return {
      zIndex: 1000 - Math.round(depth * 10),
      opacity: interpolate(
        depth,
        [lastVisible, lastVisible + 1],
        [1, 0],
        Extrapolation.CLAMP,
      ),
      transform: [
        { translateY: visibleDepth * CARD_OFFSET },
        { scale: 1 - visibleDepth * DEPTH_SCALE },
      ],
    };
  });

  // Cards behind are shaded rather than made see-through, which showed the
  // contents of one card through another
  const shadeStyle = useAnimatedStyle(() => {
    const depth = wrap(index - position.get(), count);
    const shadeDepth =
      depth > count - 1
        ? (count - depth) * Math.min(count - 1, MAX_VISIBLE_CARDS - 1)
        : Math.min(depth, MAX_VISIBLE_CARDS - 1);
    return { opacity: shadeDepth * DEPTH_SHADE };
  });

  return (
    <Animated.View
      style={[styles.cardWrapper, cardStyle]}
      accessibilityElementsHidden={!isFront}
      importantForAccessibility={isFront ? "auto" : "no-hide-descendants"}
    >
      {children}
      <Animated.View pointerEvents="none" style={[styles.shade, shadeStyle]} />
    </Animated.View>
  );
}

interface CreditCardProps {
  account: DecryptedAccount;
  gradient: [string, string];
  canSwipe: boolean;
  isFront: boolean;
}

function CreditCard({ account, gradient, canSwipe, isFront }: CreditCardProps) {
  const { data, isError, incomeEnabled, headline, formatAmount } =
    useAccountOverview(account);
  const { data: monthlyData } = useAccountMonthlyData(account.id);

  // Format account name
  const accountName = account.name.toUpperCase().slice(0, 20);

  // A dash until the figures are ready, so a loading card never reads as zero
  const show = (amount: number | undefined) =>
    amount === undefined ? "—" : formatAmount(amount);

  // Without income tracking the headline is the total spent, so show recent spending
  const stats = incomeEnabled
    ? [
        {
          label: "Total Income",
          icon: "arrow-up" as const,
          value: show(data?.income),
        },
        {
          label: "Total Spent",
          icon: "arrow-down" as const,
          value: show(data?.expenses),
        },
      ]
    : [
        {
          label: "Spent This Month",
          icon: "calendar-outline" as const,
          value: show(monthlyData?.currentMonthExpenses),
        },
        {
          label: "Spent Today",
          icon: "today-outline" as const,
          value: show(monthlyData?.todayExpenses),
        },
      ];

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      disabled={!isFront}
      onPress={() => router.push(`/accounts/${account.id}`)}
      style={styles.cardTouchable}
    >
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        {/* Card Header */}
        <View style={styles.cardHeader}>
          <Text style={styles.cardTypeLabel}>
            {account.type === "debit"
              ? "DEBIT CARD"
              : account.type === "credit"
                ? "CREDIT CARD"
                : account.type.toUpperCase()}
          </Text>
          {/* Account Name Badge */}
          <View style={styles.accountNameBadge}>
            <Text style={styles.accountNameText} numberOfLines={1}>
              {accountName}
            </Text>
          </View>
        </View>

        <View>
          <Text style={styles.balanceLabel}>
            {isError ? "Could not calculate. Tap refresh." : headline.label}
          </Text>
          <Text
            style={styles.balanceMainText}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {show(data ? headline.value : undefined)}
          </Text>
        </View>

        <View style={styles.statsRow}>
          {stats.map((stat) => (
            <View key={stat.label} style={styles.statItem}>
              <View style={styles.statHeader}>
                <Ionicons name={stat.icon} size={12} color="#FFFFFF" />
                <Text style={styles.statLabel}>{stat.label}</Text>
              </View>
              <Text
                style={styles.statValue}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {stat.value}
              </Text>
            </View>
          ))}
        </View>

        {/* Swipe Indicator - Only show if there are multiple cards */}
        {canSwipe && isFront && (
          <View style={styles.swipeIndicator}>
            <Ionicons
              name="chevron-up"
              size={16}
              color="#FFFFFF"
              style={{ opacity: 0.5 }}
            />
          </View>
        )}
      </LinearGradient>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: CARD_HEIGHT + (MAX_VISIBLE_CARDS - 1) * CARD_OFFSET,
    marginVertical: 20,
  },
  stackContainer: {
    width: "100%",
    height: "100%",
    position: "relative",
    alignItems: "center",
  },
  cardWrapper: {
    position: "absolute",
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
  },
  shade: {
    ...StyleSheet.absoluteFill,
    borderRadius: 20,
    backgroundColor: "#000000",
  },
  cardTouchable: {
    width: "100%",
    height: "100%",
  },
  card: {
    width: "100%",
    height: "100%",
    borderRadius: 20,
    padding: 20,
    paddingBottom: 22,
    justifyContent: "space-between",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 10,
    position: "relative",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTypeLabel: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 1.5,
    opacity: 0.9,
  },
  contactlessContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
  },
  contactlessWave: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    opacity: 0.8,
  },
  accountNameBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  accountNameText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  balanceLabel: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "500",
    opacity: 0.8,
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  balanceMainText: {
    color: "#FFFFFF",
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statItem: {
    flex: 1,
    // Darkened so white text stays readable on the lighter gradients
    backgroundColor: "rgba(0, 0, 0, 0.18)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 2,
  },
  statLabel: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "500",
    opacity: 0.9,
    letterSpacing: 0.3,
  },
  statValue: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  swipeIndicator: {
    position: "absolute",
    bottom: 3,
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
