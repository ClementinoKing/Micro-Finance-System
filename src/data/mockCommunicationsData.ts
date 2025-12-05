export interface Communication {
  id: string;
  client_id: string;
  client_name: string;
  loan_id: string | null;
  loan_number: string | null;
  communication_type: 'email' | 'sms' | 'phone' | 'in_person' | 'letter';
  direction: 'inbound' | 'outbound';
  subject: string | null;
  message: string;
  sent_at: string | null;
  created_by_user_id: string | null;
  created_by_user_name: string | null;
  status: 'sent' | 'delivered' | 'failed' | 'pending';
  created_at: string;
}

export const mockCommunications: Communication[] = [
  {
    id: '1',
    client_id: 'client-1',
    client_name: 'John Doe',
    loan_id: 'loan-1',
    loan_number: 'LN-2024-0001',
    communication_type: 'sms',
    direction: 'outbound',
    subject: null,
    message: 'Your loan payment of MWK 50,000 is due on 2024-02-15. Please ensure payment is made on time.',
    sent_at: '2024-01-30T10:00:00Z',
    created_by_user_id: 'user-1',
    created_by_user_name: 'Admin User',
    status: 'delivered',
    created_at: '2024-01-30T09:45:00Z',
  },
  {
    id: '2',
    client_id: 'client-2',
    client_name: 'Jane Smith',
    loan_id: 'loan-2',
    loan_number: 'LN-2024-0002',
    communication_type: 'email',
    direction: 'outbound',
    subject: 'Payment Overdue Reminder',
    message: 'Your loan payment is 15 days overdue. Please contact us immediately to arrange payment.',
    sent_at: '2024-01-28T14:30:00Z',
    created_by_user_id: 'user-2',
    created_by_user_name: 'Credit Officer',
    status: 'sent',
    created_at: '2024-01-28T14:15:00Z',
  },
  {
    id: '3',
    client_id: 'client-1',
    client_name: 'John Doe',
    loan_id: null,
    loan_number: null,
    communication_type: 'phone',
    direction: 'inbound',
    subject: null,
    message: 'Client called to inquire about loan application status',
    sent_at: null,
    created_by_user_id: 'user-1',
    created_by_user_name: 'Admin User',
    status: 'delivered',
    created_at: '2024-01-25T11:00:00Z',
  },
  {
    id: '4',
    client_id: 'client-3',
    client_name: 'Michael Johnson',
    loan_id: 'loan-3',
    loan_number: 'LN-2024-0003',
    communication_type: 'in_person',
    direction: 'outbound',
    subject: null,
    message: 'Met with client to discuss repayment plan',
    sent_at: '2024-01-27T15:00:00Z',
    created_by_user_id: 'user-2',
    created_by_user_name: 'Credit Officer',
    status: 'delivered',
    created_at: '2024-01-27T14:45:00Z',
  },
  {
    id: '5',
    client_id: 'client-4',
    client_name: 'Sarah Williams',
    loan_id: null,
    loan_number: null,
    communication_type: 'email',
    direction: 'outbound',
    subject: 'Loan Application Approved',
    message: 'Congratulations! Your loan application has been approved. Please visit our office to complete the disbursement process.',
    sent_at: '2024-01-29T09:00:00Z',
    created_by_user_id: 'user-1',
    created_by_user_name: 'Admin User',
    status: 'sent',
    created_at: '2024-01-29T08:45:00Z',
  },
  {
    id: '6',
    client_id: 'client-2',
    client_name: 'Jane Smith',
    loan_id: 'loan-2',
    loan_number: 'LN-2024-0002',
    communication_type: 'sms',
    direction: 'outbound',
    subject: null,
    message: 'Payment reminder: Your payment of MWK 100,000 is overdue by 30 days.',
    sent_at: '2024-01-26T16:00:00Z',
    created_by_user_id: 'user-2',
    created_by_user_name: 'Credit Officer',
    status: 'failed',
    created_at: '2024-01-26T15:45:00Z',
  },
];

