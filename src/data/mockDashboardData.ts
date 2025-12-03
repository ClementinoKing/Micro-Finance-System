export interface KPIData {
  totalPortfolio: number;
  activeLoans: number;
  par30: number;
  disbursedMTD: number;
  repaymentsMTD: number;
}

export interface ChartDataPoint {
  date: string;
  value: number;
}

export interface Alert {
  id: string;
  type: 'overdue' | 'reconciliation' | 'approval';
  title: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
  count?: number;
}

export interface RecentActivity {
  id: string;
  type: 'loan' | 'payment' | 'application' | 'client' | 'disbursement';
  title: string;
  description: string;
  timestamp: string;
  user?: string;
}

export const mockKPIData: KPIData = {
  totalPortfolio: 12500000,
  activeLoans: 342,
  par30: 3.2,
  disbursedMTD: 850000,
  repaymentsMTD: 720000,
};

export const mockDisbursementsData: ChartDataPoint[] = [
  { date: 'Jan', value: 12000000 },
  { date: 'Feb', value: 15000000 },
  { date: 'Mar', value: 18000000 },
  { date: 'Apr', value: 22000000 },
  { date: 'May', value: 25000000 },
  { date: 'Jun', value: 28000000 },
  { date: 'Jul', value: 32000000 },
];

export const mockRepaymentsData: ChartDataPoint[] = [
  { date: 'Jan', value: 10000000 },
  { date: 'Feb', value: 12000000 },
  { date: 'Mar', value: 14000000 },
  { date: 'Apr', value: 16000000 },
  { date: 'May', value: 18000000 },
  { date: 'Jun', value: 20000000 },
  { date: 'Jul', value: 22000000 },
];

export const mockDelinquenciesData: ChartDataPoint[] = [
  { date: '2024-01', value: 2.8 },
  { date: '2024-02', value: 3.1 },
  { date: '2024-03', value: 2.9 },
  { date: '2024-04', value: 3.3 },
  { date: '2024-05', value: 3.0 },
  { date: '2024-06', value: 3.2 },
  { date: '2024-07', value: 3.2 },
];

export const mockAlerts: Alert[] = [
  {
    id: '1',
    type: 'overdue',
    title: 'Overdue Loans',
    description: '15 loans are overdue by more than 30 days',
    priority: 'high',
    count: 15,
  },
  {
    id: '2',
    type: 'reconciliation',
    title: 'Failed Reconciliations',
    description: '3 payment reconciliations failed this week',
    priority: 'high',
    count: 3,
  },
  {
    id: '3',
    type: 'approval',
    title: 'Pending Approvals',
    description: '8 loan applications awaiting approval',
    priority: 'medium',
    count: 8,
  },
  {
    id: '4',
    type: 'overdue',
    title: 'Overdue Loans (7-30 days)',
    description: '22 loans are 7-30 days overdue',
    priority: 'medium',
    count: 22,
  },
];

export const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
};

export const mockRecentActivities: RecentActivity[] = [
  {
    id: '1',
    type: 'payment',
    title: 'Payment Received',
    description: `Loan #12345 - ${formatCurrency(1250000)} payment received`,
    timestamp: '2 minutes ago',
    user: 'Sarah Johnson',
  },
  {
    id: '2',
    type: 'loan',
    title: 'Loan Disbursed',
    description: `Loan #12346 - ${formatCurrency(5000000)} disbursed to client`,
    timestamp: '15 minutes ago',
    user: 'Michael Chen',
  },
  {
    id: '3',
    type: 'application',
    title: 'Application Submitted',
    description: 'New loan application submitted by client #789',
    timestamp: '1 hour ago',
    user: 'Emily Davis',
  },
  {
    id: '4',
    type: 'client',
    title: 'Client Created',
    description: 'New client profile created - John Smith',
    timestamp: '2 hours ago',
    user: 'David Wilson',
  },
  {
    id: '5',
    type: 'disbursement',
    title: 'Bulk Disbursement',
    description: `15 loans disbursed totaling ${formatCurrency(75000000)}`,
    timestamp: '3 hours ago',
    user: 'Admin',
  },
  {
    id: '6',
    type: 'payment',
    title: 'Payment Received',
    description: `Loan #12340 - ${formatCurrency(850000)} payment received`,
    timestamp: '4 hours ago',
    user: 'Sarah Johnson',
  },
];

export const formatNumber = (value: number): string => {
  return new Intl.NumberFormat('en-US').format(value);
};

export const formatCurrencyWithoutCode = (value: number): string => {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
};

