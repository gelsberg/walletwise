import * as React from 'react';
import { ExpenseFormDialog } from '@/features/transactions/expense-form-dialog';

const QuickAddContext = React.createContext<{ openQuickAdd: () => void }>({ openQuickAdd: () => undefined });

/** App-wide "add expense" dialog, reachable from the dashboard, the Expenses page and the mobile nav. */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const value = React.useMemo(() => ({ openQuickAdd: () => setOpen(true) }), []);
  return (
    <QuickAddContext.Provider value={value}>
      {children}
      <ExpenseFormDialog open={open} onOpenChange={setOpen} />
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd() {
  return React.useContext(QuickAddContext);
}
