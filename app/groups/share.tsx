import { File, Paths } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useRef, useState } from "react";
import { Pressable, ScrollView, Share, Text, useWindowDimensions, View } from "react-native";
import type Svg from "react-native-svg";

import { HueProvider, useHue } from "@/components/split/color";
import { BottomBar, Loading, Message, PrimaryButton, ScreenHeader, ScreenState, groupFigures, groupTransfers } from "@/components/split/parts";
import { ShareCard } from "@/components/split/share-card";
import type { SplitGroup } from "@/db/schema/types";
import { useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { toast } from "@/store/toast-store";
import { logError } from "@/utils/logger";
import { summaryText } from "@/utils/split";

export default function ShareScreen() {
  const id = Number(useLocalSearchParams<{ groupId: string }>().groupId);
  return (
    <HueProvider groupId={id}>
      <ShareRoute id={id} />
    </HueProvider>
  );
}

function ShareRoute({ id }: { id: number }) {
  useMarkInteractive();
  const { data: group, isLoading } = useSplitGroup(id);
  if (isLoading) return <ScreenState title="Share summary"><Loading /></ScreenState>;
  if (!group) {
    return <ScreenState title="Share summary"><Message title="This group is no longer here" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} /></ScreenState>;
  }
  return <SharePreview group={group} />;
}

/** Shows the picture before it is sent, with plain text as the other way. */
function SharePreview({ group }: { group: SplitGroup }) {
  const hue = useHue();
  const { width } = useWindowDimensions();
  const card = useRef<Svg>(null);
  const [busy, setBusy] = useState(false);
  const { balances, total } = groupFigures(group);
  const text = summaryText({ groupName: group.name, currency: group.currency, total, members: group.members, balances, transfers: groupTransfers(group) });
  const unnamed = group.members.some((m) => m.isMe && m.name === "Me");

  const shareImage = async () => {
    setBusy(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        if (!card.current) return reject(new Error("The summary is not on screen"));
        // No size is asked for: iOS would draw the card into a corner of a larger one.
        // Left alone, it comes out at the preview's size in screen pixels.
        card.current.toDataURL(resolve);
      });
      const name = group.name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "group";
      const file = new File(Paths.cache, `${name}-summary.png`);
      file.write(data, { encoding: "base64" });
      await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: `${group.name} summary` });
    } catch (error) {
      logError("Could not share group image:", error);
      toast.error("Could not share the image", "You can share it as text instead.");
    } finally {
      setBusy(false);
    }
  };

  const shareText = async () => {
    try {
      await Share.share({ message: text });
    } catch (error) {
      logError("Could not share group summary:", error);
      toast.error("Could not open sharing");
    }
  };

  return (
    <View className="flex-1" style={{ backgroundColor: hue.page }}>
      <ScreenHeader title="Share summary" />
      <ScrollView className="flex-1" contentContainerClassName="items-center p-5">
        <View accessible accessibilityRole="image" accessibilityLabel={text} className="overflow-hidden rounded-3xl border-2" style={{ borderColor: hue.line }}>
          <ShareCard group={group} width={Math.min(width - 44, 420)} svgRef={card} />
        </View>
        {unnamed && (
          <Text className="mt-3 text-center text-sm leading-5 text-gray-600 dark:text-gray-400">
            You appear as “Me”. Add your name in Edit group so others know who that is.
          </Text>
        )}
      </ScrollView>
      <BottomBar>
        <PrimaryButton label="Share image" icon="image-outline" busy={busy} onPress={shareImage} />
        <Pressable accessibilityRole="button" onPress={shareText} className="mt-1 min-h-11 items-center justify-center active:opacity-60">
          <Text className="text-base font-bold" style={{ color: hue.accent }}>Share as text</Text>
        </Pressable>
      </BottomBar>
    </View>
  );
}
