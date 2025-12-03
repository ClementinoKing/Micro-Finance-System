// TypeScript interfaces matching the database schema

export interface Client {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  main_phone: string;
  address?: string;
  date_of_birth?: string;
  status: 'active' | 'inactive' | 'blacklisted';
  id_type?: 'national_id' | 'passport' | 'drivers_license';
  id_number?: string;
  created_at: string;
}

export interface LoanProduct {
  id: string;
  type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group';
  name: string;
  code: string;
  interest_rate: number;
  processing_fee: number;
  min_amount: number;
  max_amount: number;
  min_term: number;
  max_term: number;
  status: 'active' | 'inactive';
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'credit_officer' | 'agent';
  status: 'active' | 'inactive' | 'suspended';
}

export interface Document {
  id: string;
  entity_type: 'client' | 'application' | 'loan';
  entity_id: string;
  document_type: string;
  name: string;
  file_path: string;
  created_at: string;
}

export interface LoanApplicationStatusHistory {
  id: string;
  application_id: string;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  changed_by_user_id?: string;
  notes?: string;
  created_at: string;
}

export interface LoanApplication {
  id: string;
  application_number: string;
  client_id: string;
  product_id: string;
  amount: number;
  term: number;
  interest_rate: number;
  processing_fee: number;
  monthly_payment: number;
  total_interest: number;
  total_amount: number;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'cancelled';
  submitted_at?: string;
  reviewed_at?: string;
  approved_at?: string;
  rejected_at?: string;
  rejection_reason?: string;
  submitted_by_user_id?: string;
  reviewed_by_user_id?: string;
  approved_by_user_id?: string;
  rejected_by_user_id?: string;
  referred_by_agent_id?: string;
  notes?: string;
  internal_notes?: string;
  created_at: string;
  updated_at: string;
}

// Combined interface for table display
export interface ApplicationListItem {
  application: LoanApplication;
  client: Client;
  product: LoanProduct;
  agent?: User;
  reviewer?: User;
  documentCount: number;
  latestStatusHistory?: LoanApplicationStatusHistory;
}

// Mock data
export const mockClients: Client[] = [
  {
    id: '1',
    first_name: 'John',
    last_name: 'Mwale',
    email: 'john.mwale@email.com',
    main_phone: '+265 991 234 567',
    address: 'Lilongwe, Area 47',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW123456789',
    created_at: '2024-01-15T10:00:00Z',
  },
  {
    id: '2',
    first_name: 'Mary',
    last_name: 'Banda',
    email: 'mary.banda@email.com',
    main_phone: '+265 992 345 678',
    address: 'Blantyre, Ndirande',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW234567890',
    created_at: '2024-02-01T10:00:00Z',
  },
  {
    id: '3',
    first_name: 'Peter',
    last_name: 'Phiri',
    email: 'peter.phiri@email.com',
    main_phone: '+265 993 456 789',
    address: 'Mzuzu, Chibavi',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW345678901',
    created_at: '2024-01-20T10:00:00Z',
  },
  {
    id: '4',
    first_name: 'Grace',
    last_name: 'Kumwenda',
    email: 'grace.kumwenda@email.com',
    main_phone: '+265 994 567 890',
    address: 'Lilongwe, Area 25',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW456789012',
    created_at: '2024-02-10T10:00:00Z',
  },
  {
    id: '5',
    first_name: 'David',
    last_name: 'Mkandawire',
    email: 'david.mkandawire@email.com',
    main_phone: '+265 995 678 901',
    address: 'Blantyre, Limbe',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW567890123',
    created_at: '2024-01-25T10:00:00Z',
  },
  {
    id: '6',
    first_name: 'Sarah',
    last_name: 'Jere',
    email: 'sarah.jere@email.com',
    main_phone: '+265 996 789 012',
    address: 'Lilongwe, Area 12',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW678901234',
    created_at: '2024-02-05T10:00:00Z',
  },
  {
    id: '7',
    first_name: 'James',
    last_name: 'Nkhoma',
    email: 'james.nkhoma@email.com',
    main_phone: '+265 997 890 123',
    address: 'Mzuzu, Luwinga',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW789012345',
    created_at: '2024-01-30T10:00:00Z',
  },
  {
    id: '8',
    first_name: 'Esther',
    last_name: 'Mbewe',
    email: 'esther.mbewe@email.com',
    main_phone: '+265 998 901 234',
    address: 'Blantyre, Nkolokosa',
    status: 'active',
    id_type: 'national_id',
    id_number: 'MW890123456',
    created_at: '2024-02-12T10:00:00Z',
  },
];

export const mockLoanProducts: LoanProduct[] = [
  {
    id: '1',
    type: 'civil',
    name: 'Civil Servant Loan',
    code: 'CSL-001',
    interest_rate: 2.5,
    processing_fee: 5000,
    min_amount: 50000,
    max_amount: 5000000,
    min_term: 6,
    max_term: 36,
    status: 'active',
  },
  {
    id: '2',
    type: 'business',
    name: 'Business Loan',
    code: 'BL-001',
    interest_rate: 3.5,
    processing_fee: 10000,
    min_amount: 100000,
    max_amount: 10000000,
    min_term: 12,
    max_term: 60,
    status: 'active',
  },
  {
    id: '3',
    type: 'contract',
    name: 'Contract Worker Loan',
    code: 'CWL-001',
    interest_rate: 3.0,
    processing_fee: 7500,
    min_amount: 75000,
    max_amount: 3000000,
    min_term: 6,
    max_term: 24,
    status: 'active',
  },
  {
    id: '4',
    type: 'private_employee',
    name: 'Private Employee Loan',
    code: 'PEL-001',
    interest_rate: 2.8,
    processing_fee: 6000,
    min_amount: 50000,
    max_amount: 4000000,
    min_term: 6,
    max_term: 36,
    status: 'active',
  },
  {
    id: '5',
    type: 'group',
    name: 'Group Loan',
    code: 'GL-001',
    interest_rate: 2.0,
    processing_fee: 3000,
    min_amount: 25000,
    max_amount: 2000000,
    min_term: 6,
    max_term: 24,
    status: 'active',
  },
];

export const mockUsers: User[] = [
  {
    id: '1',
    name: 'Michael Chen',
    email: 'michael.chen@platinumfinance.com',
    role: 'agent',
    status: 'active',
  },
  {
    id: '2',
    name: 'Sarah Johnson',
    email: 'sarah.johnson@platinumfinance.com',
    role: 'credit_officer',
    status: 'active',
  },
  {
    id: '3',
    name: 'Emily Davis',
    email: 'emily.davis@platinumfinance.com',
    role: 'agent',
    status: 'active',
  },
  {
    id: '4',
    name: 'David Wilson',
    email: 'david.wilson@platinumfinance.com',
    role: 'credit_officer',
    status: 'active',
  },
  {
    id: '5',
    name: 'John Doe',
    email: 'john.doe@platinumfinance.com',
    role: 'admin',
    status: 'active',
  },
];

export const mockLoanApplications: LoanApplication[] = [
  {
    id: '1',
    application_number: 'APP-2024-001',
    client_id: '1',
    product_id: '1',
    amount: 500000,
    term: 24,
    interest_rate: 2.5,
    processing_fee: 5000,
    monthly_payment: 25000,
    total_interest: 100000,
    total_amount: 605000,
    status: 'submitted',
    submitted_at: '2024-02-15T09:00:00Z',
    submitted_by_user_id: '1',
    referred_by_agent_id: '1',
    created_at: '2024-02-10T10:00:00Z',
    updated_at: '2024-02-15T09:00:00Z',
  },
  {
    id: '2',
    application_number: 'APP-2024-002',
    client_id: '2',
    product_id: '2',
    amount: 2000000,
    term: 36,
    interest_rate: 3.5,
    processing_fee: 10000,
    monthly_payment: 75000,
    total_interest: 700000,
    total_amount: 2710000,
    status: 'under_review',
    submitted_at: '2024-02-12T11:00:00Z',
    reviewed_at: '2024-02-13T14:00:00Z',
    submitted_by_user_id: '3',
    reviewed_by_user_id: '2',
    referred_by_agent_id: '3',
    created_at: '2024-02-08T10:00:00Z',
    updated_at: '2024-02-13T14:00:00Z',
  },
  {
    id: '3',
    application_number: 'APP-2024-003',
    client_id: '3',
    product_id: '3',
    amount: 800000,
    term: 18,
    interest_rate: 3.0,
    processing_fee: 7500,
    monthly_payment: 50000,
    total_interest: 100000,
    total_amount: 907500,
    status: 'approved',
    submitted_at: '2024-02-01T10:00:00Z',
    reviewed_at: '2024-02-02T11:00:00Z',
    approved_at: '2024-02-05T15:00:00Z',
    submitted_by_user_id: '1',
    reviewed_by_user_id: '2',
    approved_by_user_id: '4',
    referred_by_agent_id: '1',
    created_at: '2024-01-28T10:00:00Z',
    updated_at: '2024-02-05T15:00:00Z',
  },
  {
    id: '4',
    application_number: 'APP-2024-004',
    client_id: '4',
    product_id: '1',
    amount: 300000,
    term: 12,
    interest_rate: 2.5,
    processing_fee: 5000,
    monthly_payment: 27500,
    total_interest: 30000,
    total_amount: 335000,
    status: 'rejected',
    submitted_at: '2024-01-25T09:00:00Z',
    reviewed_at: '2024-01-26T10:00:00Z',
    rejected_at: '2024-01-27T14:00:00Z',
    rejection_reason: 'Insufficient documentation',
    submitted_by_user_id: '3',
    reviewed_by_user_id: '2',
    rejected_by_user_id: '2',
    referred_by_agent_id: '3',
    created_at: '2024-01-20T10:00:00Z',
    updated_at: '2024-01-27T14:00:00Z',
  },
  {
    id: '5',
    application_number: 'APP-2024-005',
    client_id: '5',
    product_id: '4',
    amount: 1200000,
    term: 24,
    interest_rate: 2.8,
    processing_fee: 6000,
    monthly_payment: 60000,
    total_interest: 240000,
    total_amount: 1446000,
    status: 'draft',
    submitted_by_user_id: '1',
    referred_by_agent_id: '1',
    created_at: '2024-02-18T10:00:00Z',
    updated_at: '2024-02-18T10:00:00Z',
  },
  {
    id: '6',
    application_number: 'APP-2024-006',
    client_id: '6',
    product_id: '5',
    amount: 500000,
    term: 12,
    interest_rate: 2.0,
    processing_fee: 3000,
    monthly_payment: 45000,
    total_interest: 40000,
    total_amount: 543000,
    status: 'submitted',
    submitted_at: '2024-02-14T08:00:00Z',
    submitted_by_user_id: '3',
    referred_by_agent_id: '3',
    created_at: '2024-02-12T10:00:00Z',
    updated_at: '2024-02-14T08:00:00Z',
  },
  {
    id: '7',
    application_number: 'APP-2024-007',
    client_id: '7',
    product_id: '2',
    amount: 3500000,
    term: 48,
    interest_rate: 3.5,
    processing_fee: 10000,
    monthly_payment: 100000,
    total_interest: 1300000,
    total_amount: 4810000,
    status: 'under_review',
    submitted_at: '2024-02-10T10:00:00Z',
    reviewed_at: '2024-02-11T11:00:00Z',
    submitted_by_user_id: '1',
    reviewed_by_user_id: '4',
    referred_by_agent_id: '1',
    created_at: '2024-02-05T10:00:00Z',
    updated_at: '2024-02-11T11:00:00Z',
  },
  {
    id: '8',
    application_number: 'APP-2024-008',
    client_id: '8',
    product_id: '1',
    amount: 750000,
    term: 18,
    interest_rate: 2.5,
    processing_fee: 5000,
    monthly_payment: 45000,
    total_interest: 60000,
    total_amount: 815000,
    status: 'approved',
    submitted_at: '2024-01-30T09:00:00Z',
    reviewed_at: '2024-01-31T10:00:00Z',
    approved_at: '2024-02-01T14:00:00Z',
    submitted_by_user_id: '3',
    reviewed_by_user_id: '2',
    approved_by_user_id: '4',
    referred_by_agent_id: '3',
    created_at: '2024-01-25T10:00:00Z',
    updated_at: '2024-02-01T14:00:00Z',
  },
  {
    id: '9',
    application_number: 'APP-2024-009',
    client_id: '1',
    product_id: '3',
    amount: 600000,
    term: 12,
    interest_rate: 3.0,
    processing_fee: 7500,
    monthly_payment: 55000,
    total_interest: 60000,
    total_amount: 667500,
    status: 'cancelled',
    submitted_at: '2024-01-15T10:00:00Z',
    submitted_by_user_id: '1',
    referred_by_agent_id: '1',
    notes: 'Cancelled by client',
    created_at: '2024-01-10T10:00:00Z',
    updated_at: '2024-01-20T10:00:00Z',
  },
  {
    id: '10',
    application_number: 'APP-2024-010',
    client_id: '2',
    product_id: '4',
    amount: 1500000,
    term: 30,
    interest_rate: 2.8,
    processing_fee: 6000,
    monthly_payment: 65000,
    total_interest: 450000,
    total_amount: 1956000,
    status: 'submitted',
    submitted_at: '2024-02-16T10:00:00Z',
    submitted_by_user_id: '3',
    referred_by_agent_id: '3',
    created_at: '2024-02-14T10:00:00Z',
    updated_at: '2024-02-16T10:00:00Z',
  },
  {
    id: '11',
    application_number: 'APP-2024-011',
    client_id: '3',
    product_id: '2',
    amount: 4500000,
    term: 60,
    interest_rate: 3.5,
    processing_fee: 10000,
    monthly_payment: 120000,
    total_interest: 2700000,
    total_amount: 7210000,
    status: 'under_review',
    submitted_at: '2024-02-08T09:00:00Z',
    reviewed_at: '2024-02-09T10:00:00Z',
    submitted_by_user_id: '1',
    reviewed_by_user_id: '4',
    referred_by_agent_id: '1',
    created_at: '2024-02-03T10:00:00Z',
    updated_at: '2024-02-09T10:00:00Z',
  },
  {
    id: '12',
    application_number: 'APP-2024-012',
    client_id: '4',
    product_id: '5',
    amount: 300000,
    term: 18,
    interest_rate: 2.0,
    processing_fee: 3000,
    monthly_payment: 20000,
    total_interest: 60000,
    total_amount: 363000,
    status: 'draft',
    submitted_by_user_id: '1',
    referred_by_agent_id: '1',
    created_at: '2024-02-19T10:00:00Z',
    updated_at: '2024-02-19T10:00:00Z',
  },
  {
    id: '13',
    application_number: 'APP-2024-013',
    client_id: '5',
    product_id: '1',
    amount: 400000,
    term: 24,
    interest_rate: 2.5,
    processing_fee: 5000,
    monthly_payment: 20000,
    total_interest: 80000,
    total_amount: 485000,
    status: 'approved',
    submitted_at: '2024-01-20T10:00:00Z',
    reviewed_at: '2024-01-21T11:00:00Z',
    approved_at: '2024-01-22T15:00:00Z',
    submitted_by_user_id: '3',
    reviewed_by_user_id: '2',
    approved_by_user_id: '4',
    referred_by_agent_id: '3',
    created_at: '2024-01-15T10:00:00Z',
    updated_at: '2024-01-22T15:00:00Z',
  },
  {
    id: '14',
    application_number: 'APP-2024-014',
    client_id: '6',
    product_id: '3',
    amount: 900000,
    term: 24,
    interest_rate: 3.0,
    processing_fee: 7500,
    monthly_payment: 45000,
    total_interest: 180000,
    total_amount: 1087500,
    status: 'rejected',
    submitted_at: '2024-02-05T09:00:00Z',
    reviewed_at: '2024-02-06T10:00:00Z',
    rejected_at: '2024-02-07T14:00:00Z',
    rejection_reason: 'Credit check failed',
    submitted_by_user_id: '1',
    reviewed_by_user_id: '4',
    rejected_by_user_id: '4',
    referred_by_agent_id: '1',
    created_at: '2024-02-01T10:00:00Z',
    updated_at: '2024-02-07T14:00:00Z',
  },
  {
    id: '15',
    application_number: 'APP-2024-015',
    client_id: '7',
    product_id: '4',
    amount: 1800000,
    term: 36,
    interest_rate: 2.8,
    processing_fee: 6000,
    monthly_payment: 70000,
    total_interest: 720000,
    total_amount: 2526000,
    status: 'submitted',
    submitted_at: '2024-02-17T10:00:00Z',
    submitted_by_user_id: '3',
    referred_by_agent_id: '3',
    created_at: '2024-02-15T10:00:00Z',
    updated_at: '2024-02-17T10:00:00Z',
  },
];

// Mock document counts (simplified - in real app would query documents table)
const documentCounts: Record<string, number> = {
  '1': 3,
  '2': 5,
  '3': 4,
  '4': 2,
  '5': 1,
  '6': 3,
  '7': 6,
  '8': 4,
  '9': 2,
  '10': 3,
  '11': 5,
  '12': 1,
  '13': 4,
  '14': 3,
  '15': 4,
};

// Helper function to combine data
export function getApplicationListItems(): ApplicationListItem[] {
  return mockLoanApplications.map((app) => {
    const client = mockClients.find((c) => c.id === app.client_id);
    const product = mockLoanProducts.find((p) => p.id === app.product_id);
    const agent = app.referred_by_agent_id
      ? mockUsers.find((u) => u.id === app.referred_by_agent_id)
      : undefined;
    const reviewer = app.reviewed_by_user_id
      ? mockUsers.find((u) => u.id === app.reviewed_by_user_id)
      : undefined;

    return {
      application: app,
      client: client!,
      product: product!,
      agent,
      reviewer,
      documentCount: documentCounts[app.id] || 0,
    };
  });
}

// Helper functions
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(dateString: string | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function getStatusBadgeColor(
  status: LoanApplication['status']
): string {
  switch (status) {
    case 'draft':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    case 'submitted':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'under_review':
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    case 'approved':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    case 'rejected':
      return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    case 'cancelled':
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

export function getStatusLabel(status: LoanApplication['status']): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'submitted':
      return 'Submitted';
    case 'under_review':
      return 'Under Review';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}

