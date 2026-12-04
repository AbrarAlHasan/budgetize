import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";

import { HueProvider, useHue } from "@/components/split/color";
import { DeleteLink, Field } from "@/components/split/fields";
import { FormScreen } from "@/components/split/form-screen";
import { Avatar, AvatarStack, Card, ClosedNotice, Loading, Message, PrimaryButton, ScreenState, SectionLabel, useSplitTheme } from "@/components/split/parts";
import { BottomSheetSelect } from "@/components/ui/bottom-sheet-select";
import type { SplitGroup } from "@/db/schema/types";
import { useDeleteSplitGroup, useGroupLinks, useSaveSplitGroup, useSplitGroup } from "@/hooks/queries/use-split-groups";
import { useMarkInteractive } from "@/hooks/use-mark-interactive";
import { confirm } from "@/store/confirm-store";
import { useSettingsStore } from "@/store/settings-store";
import { toast } from "@/store/toast-store";
import { getCurrencyName, getCurrencyOptions } from "@/utils/currencies";

interface Draft {
  key: string;
  id?: number;
  name: string;
  isMe: boolean;
}

export default function EditGroupScreen() {
  const id = Number(useLocalSearchParams<{ id?: string }>().id ?? 0);
  return (
    <HueProvider groupId={id}>
      <EditGroupRoute id={id} />
    </HueProvider>
  );
}

function EditGroupRoute({ id }: { id: number }) {
  useMarkInteractive();
  const { data: group, isLoading } = useSplitGroup(id);
  if (id && isLoading) {
    return <ScreenState title="Edit group"><Loading /></ScreenState>;
  }
  if (id && !group) {
    return <ScreenState title="Edit group"><Message title="This group is no longer here" action={<PrimaryButton label="Go back" onPress={() => router.back()} />} /></ScreenState>;
  }
  if (group?.closedAt) return <ClosedNotice />;
  return <GroupForm group={group ?? undefined} />;
}

/** State starts from the group once, so a refetch never overwrites typing. */
function GroupForm({ group }: { group?: SplitGroup }) {
  const theme = useSplitTheme();
  const hue = useHue();
  const id = group?.id ?? 0;
  const appCurrency = useSettingsStore((state) => state.settings.currency);
  const save = useSaveSplitGroup();
  const remove = useDeleteSplitGroup();
  const { data: links = [] } = useGroupLinks(id);
  const [removeRecords, setRemoveRecords] = useState(false);

  const [name, setName] = useState(group?.name ?? "");
  const [currency, setCurrency] = useState(group?.currency ?? appCurrency);
  const [members, setMembers] = useState<Draft[]>(() =>
    group
      ? group.members.map((m) => ({ key: String(m.id), id: m.id, name: m.name, isMe: m.isMe }))
      : [
          { key: "me", name: "", isMe: true },
          { key: "new-0", name: "", isMe: false },
        ],
  );
  const added = useRef(1);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const inputs = useRef(new Map<string, TextInput>());

  // The initials as they will appear, filled in while the names are typed
  const preview = members.map((m, index) => ({ id: index, name: m.name.trim() || (m.isMe ? "Me" : "?") }));

  const hasEntries = !!group && group.expenses.length + group.settlements.length > 0;

  const addPerson = () => {
    const key = `new-${added.current++}`;
    setFocusKey(key);
    setMembers((current) => [...current, { key, name: "", isMe: false }]);
  };

  const submit = () => {
    // Rows left empty are ignored rather than reported as mistakes
    const filled = members.filter((m) => m.id || m.isMe || m.name.trim());
    save.mutate(
      {
        id: id || undefined,
        name,
        currency,
        members: filled.map((m) => ({ id: m.id, isMe: m.isMe, name: m.isMe && !m.name.trim() ? "Me" : m.name })),
      },
      {
        onSuccess: (groupId) => {
          toast.success(id ? "Group updated" : "Group created");
          if (id) {
            router.back();
          } else {
            router.replace({ pathname: "/groups/[id]", params: { id: String(groupId) } });
          }
        },
      },
    );
  };

  const askToDelete = () =>
    confirm({
      title: "Delete this group?",
      message: `${group?.name} and all its expenses will be removed from this phone.${
        links.length === 0 ? "" : removeRecords ? " What it added to your accounts is removed too." : " What it added to your accounts stays."
      }`,
      confirmLabel: "Delete group",
      destructive: true,
      onConfirm: () =>
        remove.mutate({ id, removeRecords: removeRecords && links.length > 0 }, {
          onSuccess: () => {
            toast.success("Group deleted");
            router.dismissTo("/groups");
          },
        }),
    });

  return (
    <FormScreen
      title={id ? "Edit group" : "New group"}
      action={<PrimaryButton label={id ? "Save changes" : "Create group"} busy={save.isPending} disabled={!name.trim()} onPress={submit} />}
      hero={
        <View className="pt-3">
          <Text className="text-sm font-bold" style={{ color: hue.accent }}>Group name</Text>
          <TextInput
            accessibilityLabel="Group name"
            placeholder="Goa trip, Flat 4B"
            placeholderTextColor={theme.dark ? "#9CA3AF" : "#4B5563"}
            selectionColor={hue.accent}
            value={name}
            onChangeText={setName}
            autoFocus={!id}
            maxLength={60}
            className="min-h-14 border-b-2 text-gray-900 dark:text-white"
            style={{ fontSize: 28, fontWeight: "800", paddingVertical: 8, borderColor: hue.accent }}
          />
          <View className="mt-4 flex-row items-center gap-3">
            <AvatarStack members={preview} ring="#FFFFFF" size={36} />
            <Text className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              {members.length} {members.length === 1 ? "person" : "people"}
            </Text>
          </View>
        </View>
      }
    >
      {hasEntries ? (
        <Card className="mb-4">
          <SectionLabel>Currency</SectionLabel>
          <Text className="text-base font-semibold text-gray-900 dark:text-gray-100">{getCurrencyName(currency)} ({currency})</Text>
          <Text className="mt-1 text-sm text-gray-600 dark:text-gray-400">Fixed once the group has entries.</Text>
        </Card>
      ) : (
        <Card className="mb-4">
          <BottomSheetSelect label="Currency" options={getCurrencyOptions()} value={currency} onValueChange={(value) => setCurrency(String(value))} className="mb-0" />
        </Card>
      )}

      <Card>
        <SectionLabel>People</SectionLabel>
        {members.map((member, index) => (
          <View key={member.key} className="mb-2 flex-row items-center gap-2">
            <Avatar member={preview[index]} members={preview} size={40} />
            <View className="flex-1">
              <Field
                ref={(input: TextInput | null) => {
                  if (input) inputs.current.set(member.key, input);
                  else inputs.current.delete(member.key);
                }}
                accessibilityLabel={member.isMe ? "Your name" : `Person ${index + 1} name`}
                placeholder={member.isMe ? "Your name (Me)" : "Name"}
                value={member.name}
                autoFocus={focusKey === member.key}
                maxLength={40}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => {
                  const next = members[index + 1];
                  if (next) inputs.current.get(next.key)?.focus();
                  else if (member.name.trim()) addPerson();
                }}
                onChangeText={(text) => setMembers((current) => current.map((m) => (m.key === member.key ? { ...m, name: text } : m)))}
              />
            </View>
            {member.isMe ? (
              <View className="w-11 items-center">
                <Text className="text-xs font-bold" style={{ color: hue.accent }}>You</Text>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${member.name || `person ${index + 1}`}`}
                onPress={() => setMembers((current) => current.filter((m) => m.key !== member.key))}
                className="h-11 w-11 items-center justify-center"
              >
                <Ionicons name="remove-circle" size={24} color={theme.muted} />
              </Pressable>
            )}
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={addPerson}
          className="mt-1 min-h-12 flex-row items-center justify-center gap-2 rounded-full active:opacity-70"
          style={{ backgroundColor: hue.soft }}
        >
          <Ionicons name="person-add" size={18} color={hue.accent} />
          <Text className="text-base font-bold" style={{ color: hue.accent }}>Add person</Text>
        </Pressable>
      </Card>

      {links.length > 0 && (
        <View className="mt-4 min-h-14 flex-row items-center gap-3 rounded-3xl p-4" style={{ backgroundColor: hue.card }}>
          <Text className="flex-1 text-sm leading-5 text-gray-700 dark:text-gray-300">
            When deleting, also remove what this group added to my accounts
          </Text>
          <Switch
            accessibilityLabel="When deleting, also remove what this group added to my accounts"
            value={removeRecords}
            onValueChange={setRemoveRecords}
            trackColor={{ true: hue.main }}
          />
        </View>
      )}
      {!!id && <DeleteLink label="Delete group" onPress={askToDelete} />}
    </FormScreen>
  );
}
