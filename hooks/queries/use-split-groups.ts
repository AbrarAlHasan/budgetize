import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  SaveSplitExpenseInput,
  SaveSplitGroupInput,
  SaveSplitSettlementInput,
  SplitLinkChoice,
} from "@/db/schema/types";
import { findGroupLinks, findTransactionLink, unlinkTransaction } from "@/repositories/split-link.repository";
import { splitRepository, SplitRuleError } from "@/repositories/split.repository";
import { syncWidgetData } from "@/services/widget-sync";
import { toast } from "@/store/toast-store";
import { logError } from "@/utils/logger";

const KEY = ["split-groups"] as const;

export function useSplitGroups() {
  return useQuery({ queryKey: [...KEY, "list"], queryFn: () => splitRepository.findAll() });
}

export function useSplitGroup(id: number) {
  return useQuery({
    queryKey: [...KEY, "detail", id],
    queryFn: () => splitRepository.findById(id),
    enabled: id > 0,
  });
}

export function useGroupLinks(groupId: number) {
  return useQuery({
    queryKey: [...KEY, "links", groupId],
    queryFn: () => findGroupLinks(groupId),
    enabled: groupId > 0,
    // Forms copy this into their state once, so it must not come from an old cache
    refetchOnMount: "always",
  });
}

export function useTransactionLink(transactionId: number) {
  return useQuery({
    queryKey: [...KEY, "transaction", transactionId],
    queryFn: () => findTransactionLink(transactionId),
    enabled: transactionId > 0,
  });
}

/** Everything that shows transactions or balances, which group entries can change. */
const BUDGET_KEYS = [
  "transactions",
  "dashboard",
  "dashboard-latest-transactions",
  "reports",
  "spendingVelocity",
  "accountSpendingVelocity",
  "account-balances",
  "accountMonthlyData",
];

/** Failures are reported here, so screens only handle success. */
function useSplitMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      syncWidgetData().catch((error) => logError("Widget sync after a group change failed:", error));
      return Promise.all(
        [KEY, ...BUDGET_KEYS.map((key) => [key])].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    onError: (error) => {
      if (error instanceof SplitRuleError) {
        toast.error(error.message);
        return;
      }
      logError("Group change failed:", error);
      toast.error("Could not save", "Nothing was changed. Try again.");
    },
  });
}

export const useSaveSplitGroup = () =>
  useSplitMutation((input: SaveSplitGroupInput) => splitRepository.saveGroup(input));
export const useDeleteSplitGroup = () =>
  useSplitMutation(({ id, removeRecords }: { id: number; removeRecords: boolean }) =>
    splitRepository.deleteGroup(id, { removeRecords }),
  );
export const useSetGroupClosed = () =>
  useSplitMutation(({ id, closed }: { id: number; closed: boolean }) => splitRepository.setClosed(id, closed));
export const useUnlinkTransaction = () => useSplitMutation((id: number) => unlinkTransaction(id));
export const useSaveSplitExpense = () =>
  useSplitMutation((input: SaveSplitExpenseInput) => splitRepository.saveExpense(input));
export const useDeleteSplitExpense = () =>
  useSplitMutation((id: number) => splitRepository.deleteExpense(id));
export const useAddSplitSettlement = () =>
  useSplitMutation((input: SaveSplitSettlementInput) => splitRepository.addSettlement(input));
export const useDeleteSplitSettlement = () =>
  useSplitMutation((id: number) => splitRepository.deleteSettlement(id));
export const useStartGroupSync = () =>
  useSplitMutation(({ groupId, choice }: { groupId: number; choice: NonNullable<SplitLinkChoice> }) =>
    splitRepository.startSync(groupId, choice),
  );
export const useStopGroupSync = () => useSplitMutation((id: number) => splitRepository.stopSync(id));
export const useRemoveGroupSync = () => useSplitMutation((id: number) => splitRepository.removeSync(id));
