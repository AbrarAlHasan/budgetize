import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { HueProvider } from "@/components/split/color";
import { Field } from "@/components/split/fields";
import { FormScreen } from "@/components/split/form-screen";
import { ClosedNotice, Loading, Message, PrimaryButton, ScreenState, SectionLabel } from "@/components/split/parts";
import { BottomSheetSelect } from "@/components/ui/bottom-sheet-select";
import type { SplitGroup, SplitLink, SplitSyncResult } from "@/db/schema/types";
import { useAccounts } from "@/hooks/queries/use-accounts";
import { useGroupLinks, useSplitGroup, useStartGroupSync } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { useSettingsStore } from "@/store/settings-store";
import { toast } from "@/store/toast-store";

const summary = ({ added, updated, removed }: SplitSyncResult) =>
  [added && `${added} added`, updated && `${updated} updated`, removed && `${removed} removed`]
    .filter(Boolean)
    .join(", ") || "Everything was already up to date";

function SyncForm({ group, links }: { group: SplitGroup; links: SplitLink[] }) {
  const base = useSettingsStore((state) => state.settings.currency) || "INR";
  const { data: accounts = [] } = useAccounts();
  const start = useStartGroupSync();
  const same = base === group.currency;
  const saved =
    (group.sync.baseCurrency === base ? group.sync.rate : null) ?? links.find((l) => l.baseCurrency === base)?.rate;
  const [picked, setPicked] = useState<number | null>(group.sync.accountId);
  const [rateText, setRateText] = useState(saved ? String(Number(saved.toPrecision(6))) : "");

  const known = (id?: number | null) => accounts.some((a) => a.id === id);
  const accountId = [picked, links[0]?.accountId, accounts.length === 1 ? accounts[0].id : null].find(known) ?? null;
  const rate = same ? 1 : Number(rateText.replace(",", ".")) || 0;
  const again = group.sync.state === "paused";

  const submit = () => {
    if (accountId === null || rate <= 0) return;
    start.mutate(
      { groupId: group.id, choice: { accountId, baseCurrency: base, rate } },
      {
        onSuccess: (result) => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.success("Sync is on", summary(result));
          router.back();
        },
      },
    );
  };

  const points = [
    "Every entry that involves you goes into your expenses. Your share counts as spending; money paid for others only changes the account balance.",
    again || links.length > 0
      ? "Records already there are updated to match the group. Missing ones are added, including any you deleted."
      : "While sync is on, changes in the group are applied as you save them.",
    links.length > 0 ? "Existing records keep their account and rate. The ones below are for new records." : "",
  ].filter(Boolean);

  return (
    <FormScreen
      title={again ? "Start sync again" : "Sync with expenses"}
      action={<PrimaryButton label="Start sync" icon="sync" busy={start.isPending} disabled={accountId === null || rate <= 0} onPress={submit} />}
      hero={<Text className="text-2xl font-extrabold text-gray-900 dark:text-white">Put {group.name} in your expenses</Text>}
    >
      {points.map((point) => (
        <Text key={point} className="mb-3 text-base leading-6 text-gray-700 dark:text-gray-300">{point}</Text>
      ))}
      {accounts.length === 0 ? (
        <Text className="mt-2 text-sm text-orange-700 dark:text-orange-400">Create an account first, in the Accounts tab.</Text>
      ) : (
        <BottomSheetSelect
          label="Account"
          placeholder="Choose an account"
          options={accounts.map((a) => ({ label: a.name, value: a.id }))}
          value={accountId}
          onValueChange={(value) => setPicked(Number(value))}
          className="mt-2"
        />
      )}
      {!same && (
        <View className="mt-4">
          <SectionLabel>1 {group.currency} in {base}</SectionLabel>
          <Field
            accessibilityLabel={`Rate: 1 ${group.currency} in ${base}`}
            keyboardType="decimal-pad"
            placeholder="Rate"
            value={rateText}
            onChangeText={(text) => /^\d{0,9}([.,]\d{0,8})?$/.test(text) && setRateText(text)}
          />
          <Text className="mt-1 text-sm text-gray-500 dark:text-gray-400">You can correct the rate on any single entry.</Text>
        </View>
      )}
    </FormScreen>
  );
}

export default function SyncScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  return (
    <HueProvider groupId={Number(groupId)}>
      <SyncRoute />
    </HueProvider>
  );
}

function SyncRoute() {
  useMarkInteractive();
  const id = Number(useLocalSearchParams<{ groupId: string }>().groupId);
  const { data: group, isLoading } = useSplitGroup(id);
  const links = useGroupLinks(id);
  if (isLoading || (!links.isFetchedAfterMount && !links.isError)) return <ScreenState title="Sync"><Loading /></ScreenState>;
  if (!group || !links.data) {
    return <ScreenState title="Sync"><Message title="This group is no longer here" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} /></ScreenState>;
  }
  if (group.closedAt) return <ClosedNotice />;
  return <SyncForm group={group} links={links.data} />;
}
