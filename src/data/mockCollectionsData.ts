export interface CollectionItem {
  id: string;
  loan_id: string;
  loan_number: string;
  client_id: string;
  client_name: string;
  client_email: string;
  principal_amount: number;
  outstanding_amount: number;
  monthly_payment: number;
  days_overdue: number;
  last_payment_date: string | null;
  next_payment_date: string | null;
  status: 'overdue' | 'delinquent' | 'in_collections' | 'resolved' | 'collected';
  is_persisted_resolved?: boolean;
  reminders_sent_count?: number;
  last_reminder_sent_at?: string | null;
  collection_priority: 'low' | 'medium' | 'high' | 'critical';
  assigned_to: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export const mockCollections: CollectionItem[] = [
  {
    id: '1',
    loan_id: 'loan-1',
    loan_number: 'LN-2024-0001',
    client_id: 'client-1',
    client_name: 'John Doe',
    client_email: 'john.doe@example.com',
    principal_amount: 500000,
    outstanding_amount: 450000,
    monthly_payment: 50000,
    days_overdue: 15,
    last_payment_date: '2024-01-15',
    next_payment_date: '2024-02-15',
    status: 'overdue',
    collection_priority: 'medium',
    assigned_to: 'officer-1',
    notes: 'Client contacted, promised payment by end of week',
    created_at: '2024-01-20T10:00:00Z',
    updated_at: '2024-01-25T14:30:00Z',
  },
  {
    id: '2',
    loan_id: 'loan-2',
    loan_number: 'LN-2024-0002',
    client_id: 'client-2',
    client_name: 'Jane Smith',
    client_email: 'jane.smith@example.com',
    principal_amount: 1000000,
    outstanding_amount: 850000,
    monthly_payment: 75000,
    days_overdue: 45,
    last_payment_date: '2023-12-10',
    next_payment_date: '2024-01-10',
    status: 'delinquent',
    collection_priority: 'high',
    assigned_to: 'officer-2',
    notes: 'Multiple missed payments, escalation required',
    created_at: '2024-01-05T09:00:00Z',
    updated_at: '2024-01-28T16:00:00Z',
  },
  {
    id: '3',
    loan_id: 'loan-3',
    loan_number: 'LN-2024-0003',
    client_id: 'client-3',
    client_name: 'Michael Johnson',
    client_email: 'michael.j@example.com',
    principal_amount: 750000,
    outstanding_amount: 600000,
    monthly_payment: 60000,
    days_overdue: 90,
    last_payment_date: '2023-11-01',
    next_payment_date: '2023-12-01',
    status: 'in_collections',
    collection_priority: 'critical',
    assigned_to: 'officer-1',
    notes: 'Legal action being considered',
    created_at: '2023-12-15T11:00:00Z',
    updated_at: '2024-01-30T10:00:00Z',
  },
  {
    id: '4',
    loan_id: 'loan-4',
    loan_number: 'LN-2024-0004',
    client_id: 'client-4',
    client_name: 'Sarah Williams',
    client_email: 'sarah.w@example.com',
    principal_amount: 300000,
    outstanding_amount: 250000,
    monthly_payment: 27500,
    days_overdue: 30,
    last_payment_date: '2024-01-01',
    next_payment_date: '2024-02-01',
    status: 'delinquent',
    collection_priority: 'high',
    assigned_to: null,
    notes: null,
    created_at: '2024-01-10T08:00:00Z',
    updated_at: '2024-01-10T08:00:00Z',
  },
  {
    id: '5',
    loan_id: 'loan-5',
    loan_number: 'LN-2024-0005',
    client_id: 'client-5',
    client_name: 'David Brown',
    client_email: 'david.brown@example.com',
    principal_amount: 2000000,
    outstanding_amount: 1800000,
    monthly_payment: 150000,
    days_overdue: 10,
    last_payment_date: '2024-01-20',
    next_payment_date: '2024-02-20',
    status: 'overdue',
    collection_priority: 'low',
    assigned_to: 'officer-2',
    notes: 'First reminder sent',
    created_at: '2024-01-25T12:00:00Z',
    updated_at: '2024-01-25T12:00:00Z',
  },
];
