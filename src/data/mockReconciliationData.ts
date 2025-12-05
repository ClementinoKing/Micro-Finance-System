export interface ReconciliationRecord {
  id: string;
  reconciliation_number: string;
  account: string;
  reconciliation_date: string;
  opening_balance: number;
  transactions_count: number;
  total_debits: number;
  total_credits: number;
  closing_balance: number;
  status: 'pending' | 'completed' | 'discrepancies';
  discrepancies: number;
  discrepancy_amount: number | null;
  notes: string | null;
  created_by_user_id: string | null;
  created_at: string;
  completed_at: string | null;
}

export const mockReconciliations: ReconciliationRecord[] = [
  {
    id: '1',
    reconciliation_number: 'REC-2024-0001',
    account: 'Cash',
    reconciliation_date: '2024-01-31',
    opening_balance: 5000000,
    transactions_count: 45,
    total_debits: 2500000,
    total_credits: 3000000,
    closing_balance: 5500000,
    status: 'completed',
    discrepancies: 0,
    discrepancy_amount: null,
    notes: 'Reconciliation completed successfully',
    created_by_user_id: 'user-1',
    created_at: '2024-01-31T09:00:00Z',
    completed_at: '2024-01-31T10:30:00Z',
  },
  {
    id: '2',
    reconciliation_number: 'REC-2024-0002',
    account: 'Loans Receivable',
    reconciliation_date: '2024-01-31',
    opening_balance: 50000000,
    transactions_count: 120,
    total_debits: 15000000,
    total_credits: 5000000,
    closing_balance: 60000000,
    status: 'completed',
    discrepancies: 0,
    discrepancy_amount: null,
    notes: null,
    created_by_user_id: 'user-1',
    created_at: '2024-01-31T11:00:00Z',
    completed_at: '2024-01-31T12:00:00Z',
  },
  {
    id: '3',
    reconciliation_number: 'REC-2024-0003',
    account: 'Processing Fees Income',
    reconciliation_date: '2024-01-31',
    opening_balance: 0,
    transactions_count: 25,
    total_debits: 0,
    total_credits: 500000,
    closing_balance: 500000,
    status: 'discrepancies',
    discrepancies: 2,
    discrepancy_amount: 50000,
    notes: 'Two transactions missing from records',
    created_by_user_id: 'user-2',
    created_at: '2024-01-31T14:00:00Z',
    completed_at: null,
  },
  {
    id: '4',
    reconciliation_number: 'REC-2024-0004',
    account: 'Penalty Income',
    reconciliation_date: '2024-01-31',
    opening_balance: 0,
    transactions_count: 8,
    total_debits: 0,
    total_credits: 75000,
    closing_balance: 75000,
    status: 'pending',
    discrepancies: 0,
    discrepancy_amount: null,
    notes: null,
    created_by_user_id: 'user-2',
    created_at: '2024-01-31T15:00:00Z',
    completed_at: null,
  },
  {
    id: '5',
    reconciliation_number: 'REC-2024-0005',
    account: 'Commission Expense',
    reconciliation_date: '2024-01-31',
    opening_balance: 0,
    transactions_count: 12,
    total_debits: 300000,
    total_credits: 0,
    closing_balance: -300000,
    status: 'completed',
    discrepancies: 0,
    discrepancy_amount: null,
    notes: 'All commission payments verified',
    created_by_user_id: 'user-1',
    created_at: '2024-01-31T16:00:00Z',
    completed_at: '2024-01-31T16:45:00Z',
  },
];

