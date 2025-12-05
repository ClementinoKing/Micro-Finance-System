export interface Report {
  id: string;
  name: string;
  description: string;
  category: 'portfolio' | 'performance' | 'collection' | 'financial' | 'client';
  last_generated: string | null;
  last_generated_by: string | null;
  export_formats: ('pdf' | 'csv' | 'excel')[];
}

export const mockReports: Report[] = [
  {
    id: '1',
    name: 'Portfolio Summary',
    description: 'Overview of all loans in the portfolio including status, amounts, and performance metrics',
    category: 'portfolio',
    last_generated: '2024-01-30T10:00:00Z',
    last_generated_by: 'user-1',
    export_formats: ['pdf', 'csv', 'excel'],
  },
  {
    id: '2',
    name: 'Loan Performance',
    description: 'Detailed analysis of loan performance including repayment rates, defaults, and trends',
    category: 'performance',
    last_generated: '2024-01-29T14:30:00Z',
    last_generated_by: 'user-2',
    export_formats: ['pdf', 'excel'],
  },
  {
    id: '3',
    name: 'Collection Report',
    description: 'Report on overdue loans, collection activities, and recovery rates',
    category: 'collection',
    last_generated: '2024-01-28T09:15:00Z',
    last_generated_by: 'user-1',
    export_formats: ['pdf', 'csv', 'excel'],
  },
  {
    id: '4',
    name: 'Financial Summary',
    description: 'Comprehensive financial report including income, expenses, and balance sheet',
    category: 'financial',
    last_generated: '2024-01-31T16:00:00Z',
    last_generated_by: 'user-1',
    export_formats: ['pdf', 'excel'],
  },
  {
    id: '5',
    name: 'Client Reports',
    description: 'Individual client reports with loan history, payment records, and account status',
    category: 'client',
    last_generated: null,
    last_generated_by: null,
    export_formats: ['pdf', 'csv'],
  },
  {
    id: '6',
    name: 'Disbursement Report',
    description: 'Report on all loan disbursements including amounts, dates, and recipients',
    category: 'portfolio',
    last_generated: '2024-01-27T11:00:00Z',
    last_generated_by: 'user-2',
    export_formats: ['pdf', 'csv', 'excel'],
  },
  {
    id: '7',
    name: 'Repayment Analysis',
    description: 'Analysis of repayment patterns, trends, and forecasting',
    category: 'performance',
    last_generated: '2024-01-26T13:45:00Z',
    last_generated_by: 'user-1',
    export_formats: ['pdf', 'excel'],
  },
  {
    id: '8',
    name: 'Product Performance',
    description: 'Performance metrics for each loan product including utilization and profitability',
    category: 'performance',
    last_generated: null,
    last_generated_by: null,
    export_formats: ['pdf', 'csv', 'excel'],
  },
];

