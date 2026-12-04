import { useRef, useCallback, useState } from 'react';
import { router } from 'expo-router';
import { useDeleteTransaction } from '@/hooks/queries/use-transactions';
import { transactionRepository } from '@/repositories/transaction.repository';
import { transactionTagRepository } from '@/repositories/transaction-tag.repository';
import { TransactionActionsBottomSheetRef } from '@/components/transaction-actions-bottom-sheet';
import { confirm } from '@/store/confirm-store';
import { toast } from '@/store/toast-store';

export function useTransactionActions() {
  const actionsBottomSheetRef = useRef<TransactionActionsBottomSheetRef>(null);
  const [selectedTransactionId, setSelectedTransactionId] = useState<number | null>(null);
  const deleteTransaction = useDeleteTransaction();

  const handleLongPress = useCallback((transactionId: number) => {
    setSelectedTransactionId(transactionId);
    actionsBottomSheetRef.current?.present();
  }, []);

  const handleEdit = useCallback(() => {
    if (!selectedTransactionId) return;
    actionsBottomSheetRef.current?.dismiss();
    router.push(`/expenses/${selectedTransactionId}`);
    setSelectedTransactionId(null);
  }, [selectedTransactionId]);

  const handleDelete = useCallback(() => {
    if (!selectedTransactionId) return;
    actionsBottomSheetRef.current?.dismiss();
    
    const transactionId = selectedTransactionId;
    setSelectedTransactionId(null);
    
    confirm({
      title: 'Delete Transaction',
      message: 'Are you sure you want to delete this transaction?',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteTransaction.mutateAsync(transactionId);
        } catch (error) {
          toast.error('Failed to delete transaction');
        }
      },
    });
  }, [selectedTransactionId, deleteTransaction]);

  const handleDuplicate = useCallback(async () => {
    if (!selectedTransactionId) return;
    actionsBottomSheetRef.current?.dismiss();
    
    const transactionId = selectedTransactionId;
    setSelectedTransactionId(null);
    
    try {
      // Fetch transaction data
      const transaction = await transactionRepository.findById(transactionId);
      if (!transaction) {
        toast.error('Transaction not found');
        return;
      }

      // Decrypt transaction
      const decryptedTransaction = await transactionRepository.decryptTransaction(transaction);

      // Fetch tags
      const transactionTags = await transactionTagRepository.findByTransactionId(transactionId);
      const tagIds = transactionTags.map(tt => tt.tag_id);

      // Navigate to add screen with prefilled data
      router.push({
        pathname: '/expenses/add',
        params: {
          from: 'Transactions',
          duplicate: 'true',
          amount: decryptedTransaction.amount.toString(),
          type: decryptedTransaction.type,
          accountId: decryptedTransaction.account_id.toString(),
          categoryId: decryptedTransaction.category_id?.toString() || '',
          date: decryptedTransaction.date,
          note: decryptedTransaction.note || '',
          paymentMode: decryptedTransaction.payment_mode || '',
          tagIds: tagIds.join(','),
        },
      });
    } catch (error) {
      toast.error('Failed to duplicate transaction');
    }
  }, [selectedTransactionId]);

  return {
    actionsBottomSheetRef,
    handleLongPress,
    handleEdit,
    handleDelete,
    handleDuplicate,
  };
}

