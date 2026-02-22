import { fetchLoans } from './loans';
import { fetchRepayments, type RepaymentWithRelations } from './repayments';
import { fetchClients } from './clients';
import { fetchCollections } from './collections';
import { fetchAllJournals } from './financialJournal';
import { fetchLoanProducts } from './loanProducts';
import type { ReportData } from './documentGenerators';

// Helper function to get client display name: group name for group loans, client name for individual loans
function getClientDisplayName(repayment: RepaymentWithRelations): string {
  // Check if it's a group loan (has application with group_name)
  if (repayment.loan.application?.group_name) {
    return repayment.loan.application.group_name;
  }
  // Otherwise, use client name
  if (repayment.loan.client) {
    return `${repayment.loan.client.first_name} ${repayment.loan.client.last_name}`;
  }
  return 'N/A';
}

/**
 * Format currency value
 */
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Format date
 */
function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

/**
 * Filter data by date range
 */
function filterByDateRange<T extends { created_at?: string; disbursement_date?: string | null; payment_date?: string; approved_date?: string | null }>(
  data: T[],
  dateFrom: string,
  dateTo: string,
  dateField: 'created_at' | 'disbursement_date' | 'payment_date' | 'approved_date' = 'created_at'
): T[] {
  const from = new Date(dateFrom);
  const to = new Date(dateTo);
  to.setHours(23, 59, 59, 999); // Include entire end date

  return data.filter((item) => {
    const dateValue = dateField === 'disbursement_date' || dateField === 'approved_date'
      ? item[dateField]
      : item[dateField as 'created_at' | 'payment_date'];
    
    if (!dateValue) return false;
    const itemDate = new Date(dateValue);
    return itemDate >= from && itemDate <= to;
  });
}

/**
 * Portfolio Summary Report
 */
export async function aggregatePortfolioSummary(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: loans, error } = await fetchLoans();
  if (error || !loans) {
    throw new Error(`Failed to fetch loans: ${error?.message || 'Unknown error'}`);
  }

  // Filter loans by creation date
  const filteredLoans = filterByDateRange(loans, dateFrom, dateTo, 'created_at');

  // Calculate summary metrics
  const totalLoans = filteredLoans.length;
  const totalPrincipal = filteredLoans.reduce((sum, loan) => sum + loan.principal_amount, 0);
  const totalOutstanding = filteredLoans.reduce((sum, loan) => sum + loan.total_outstanding, 0);
  const totalPaid = filteredLoans.reduce((sum, loan) => sum + loan.total_paid, 0);
  const activeLoans = filteredLoans.filter((l) => l.status === 'active').length;
  const completedLoans = filteredLoans.filter((l) => l.status === 'completed').length;
  const defaultedLoans = filteredLoans.filter((l) => l.status === 'defaulted').length;

  // Status breakdown (commented out - not currently used in report)
  // const statusBreakdown = filteredLoans.reduce((acc, loan) => {
  //   acc[loan.status] = (acc[loan.status] || 0) + 1;
  //   return acc;
  // }, {} as Record<string, number>);

  // Loan details table
  const loanRows = filteredLoans.map((loan) => [
    loan.loan_number,
    `${loan.client.first_name} ${loan.client.last_name}`,
    loan.product.name,
    formatCurrency(loan.principal_amount),
    formatCurrency(loan.total_amount),
    formatCurrency(loan.total_outstanding),
    formatCurrency(loan.total_paid),
    loan.status.charAt(0).toUpperCase() + loan.status.slice(1),
    formatDate(loan.disbursement_date),
    formatDate(loan.maturity_date),
  ]);

  return {
    title: 'Portfolio Summary Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Loans': totalLoans,
      'Active Loans': activeLoans,
      'Completed Loans': completedLoans,
      'Defaulted Loans': defaultedLoans,
      'Total Principal': formatCurrency(totalPrincipal),
      'Total Outstanding': formatCurrency(totalOutstanding),
      'Total Paid': formatCurrency(totalPaid),
      'Collection Rate': totalPrincipal > 0 ? `${((totalPaid / totalPrincipal) * 100).toFixed(2)}%` : '0%',
    },
    tables: [
      {
        title: 'Loan Details',
        headers: [
          'Loan Number',
          'Client Name',
          'Product',
          'Principal Amount',
          'Total Amount',
          'Outstanding',
          'Paid',
          'Status',
          'Disbursement Date',
          'Maturity Date',
        ],
        rows: loanRows,
      },
    ],
  };
}

/**
 * Loan Performance Report
 */
export async function aggregateLoanPerformance(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: loans, error } = await fetchLoans();
  if (error || !loans) {
    throw new Error(`Failed to fetch loans: ${error?.message || 'Unknown error'}`);
  }

  const { data: repayments, error: repaymentError } = await fetchRepayments();
  if (repaymentError || !repayments) {
    throw new Error(`Failed to fetch repayments: ${repaymentError?.message || 'Unknown error'}`);
  }

  // Filter by date range
  const filteredLoans = filterByDateRange(loans, dateFrom, dateTo, 'created_at');
  const filteredRepayments = filterByDateRange(repayments, dateFrom, dateTo, 'payment_date');

  // Calculate performance metrics
  const totalLoans = filteredLoans.length;
  const activeLoans = filteredLoans.filter((l) => l.status === 'active').length;
  const defaultedLoans = filteredLoans.filter((l) => l.status === 'defaulted').length;
  const totalPrincipal = filteredLoans.reduce((sum, loan) => sum + loan.principal_amount, 0);
  const totalRepayments = filteredRepayments.reduce((sum, r) => sum + r.amount, 0);
  const onTimeRepayments = filteredRepayments.filter((r) => {
    if (!r.schedule) return false;
    const paymentDate = new Date(r.payment_date);
    const dueDate = new Date(r.schedule.due_date);
    return paymentDate <= dueDate;
  }).length;
  const repaymentRate = totalLoans > 0 ? (activeLoans / totalLoans) * 100 : 0;
  const defaultRate = totalLoans > 0 ? (defaultedLoans / totalLoans) * 100 : 0;

  // Performance by loan
  const performanceRows = filteredLoans.map((loan) => {
    const loanRepayments = filteredRepayments.filter((r) => r.loan_id === loan.id);
    const repaymentAmount = loanRepayments.reduce((sum, r) => sum + r.amount, 0);
    const repaymentRate = loan.principal_amount > 0
      ? (repaymentAmount / loan.principal_amount) * 100
      : 0;

    return [
      loan.loan_number,
      `${loan.client.first_name} ${loan.client.last_name}`,
      formatCurrency(loan.principal_amount),
      formatCurrency(loan.total_outstanding),
      formatCurrency(repaymentAmount),
      `${repaymentRate.toFixed(2)}%`,
      loan.status.charAt(0).toUpperCase() + loan.status.slice(1),
      loan.days_overdue || 0,
    ];
  });

  return {
    title: 'Loan Performance Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Loans': totalLoans,
      'Active Loans': activeLoans,
      'Defaulted Loans': defaultedLoans,
      'Total Principal': formatCurrency(totalPrincipal),
      'Total Repayments': formatCurrency(totalRepayments),
      'Repayment Rate': `${repaymentRate.toFixed(2)}%`,
      'Default Rate': `${defaultRate.toFixed(2)}%`,
      'On-Time Payments': onTimeRepayments,
    },
    tables: [
      {
        title: 'Loan Performance Details',
        headers: [
          'Loan Number',
          'Client Name',
          'Principal',
          'Outstanding',
          'Repaid',
          'Repayment Rate',
          'Status',
          'Days Overdue',
        ],
        rows: performanceRows,
      },
    ],
  };
}

/**
 * Collection Report
 */
export async function aggregateCollectionReport(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: collections, error } = await fetchCollections();
  if (error || !collections) {
    throw new Error(`Failed to fetch collections: ${error?.message || 'Unknown error'}`);
  }

  // Filter by date range (using created_at)
  const filteredCollections = filterByDateRange(collections, dateFrom, dateTo, 'created_at');

  // Calculate metrics
  const totalOverdue = filteredCollections.length;
  const totalOutstanding = filteredCollections.reduce((sum, c) => sum + c.outstanding_amount, 0);
  const critical = filteredCollections.filter((c) => c.collection_priority === 'critical').length;
  const high = filteredCollections.filter((c) => c.collection_priority === 'high').length;
  const medium = filteredCollections.filter((c) => c.collection_priority === 'medium').length;
  const low = filteredCollections.filter((c) => c.collection_priority === 'low').length;

  // Collection details
  const collectionRows = filteredCollections.map((collection) => [
    collection.loan_number,
    collection.client_name,
    collection.client_email,
    formatCurrency(collection.principal_amount),
    formatCurrency(collection.outstanding_amount),
    collection.days_overdue,
    collection.status.charAt(0).toUpperCase() + collection.status.slice(1),
    collection.collection_priority.charAt(0).toUpperCase() + collection.collection_priority.slice(1),
    formatDate(collection.last_payment_date),
    formatDate(collection.next_payment_date),
  ]);

  return {
    title: 'Collection Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Overdue Loans': totalOverdue,
      'Total Outstanding': formatCurrency(totalOutstanding),
      'Critical Priority': critical,
      'High Priority': high,
      'Medium Priority': medium,
      'Low Priority': low,
    },
    tables: [
      {
        title: 'Overdue Loans',
        headers: [
          'Loan Number',
          'Client Name',
          'Email',
          'Principal',
          'Outstanding',
          'Days Overdue',
          'Status',
          'Priority',
          'Last Payment',
          'Next Payment',
        ],
        rows: collectionRows,
      },
    ],
  };
}

/**
 * Financial Summary Report
 */
export async function aggregateFinancialSummary(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: journals, error } = await fetchAllJournals();
  if (error || !journals) {
    throw new Error(`Failed to fetch journals: ${error?.message || 'Unknown error'}`);
  }

  // Filter by date range
  const filteredJournals = filterByDateRange(journals, dateFrom, dateTo, 'created_at');

  // Calculate financial metrics
  const disbursements = filteredJournals
    .filter((j) => j.journal_type === 'disbursement' && j.posted)
    .reduce((sum, j) => sum + j.amount, 0);
  const repayments = filteredJournals
    .filter((j) => j.journal_type === 'repayment' && j.posted)
    .reduce((sum, j) => sum + j.amount, 0);
  const fees = filteredJournals
    .filter((j) => j.journal_type === 'fee' && j.posted)
    .reduce((sum, j) => sum + j.amount, 0);
  const penalties = filteredJournals
    .filter((j) => j.journal_type === 'penalty' && j.posted)
    .reduce((sum, j) => sum + j.amount, 0);
  const interestIncome = filteredJournals
    .filter((j) => j.credit_account === 'interest_income' && j.posted)
    .reduce((sum, j) => sum + j.amount, 0);

  const totalIncome = repayments + fees + penalties + interestIncome;
  const netCashFlow = totalIncome - disbursements;

  // Journal entries table
  const journalRows = filteredJournals
    .filter((j) => j.posted)
    .map((journal) => [
      journal.journal_number,
      journal.journal_type.charAt(0).toUpperCase() + journal.journal_type.slice(1),
      formatCurrency(journal.amount),
      journal.debit_account,
      journal.credit_account,
      journal.posted ? 'Yes' : 'No',
      formatDate(journal.created_at),
    ]);

  return {
    title: 'Financial Summary Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Disbursements': formatCurrency(disbursements),
      'Total Repayments': formatCurrency(repayments),
      'Interest Income': formatCurrency(interestIncome),
      'Fees Collected': formatCurrency(fees),
      'Penalties Collected': formatCurrency(penalties),
      'Total Income': formatCurrency(totalIncome),
      'Net Cash Flow': formatCurrency(netCashFlow),
    },
    tables: [
      {
        title: 'Journal Entries',
        headers: [
          'Journal Number',
          'Type',
          'Amount',
          'Debit Account',
          'Credit Account',
          'Posted',
          'Date',
        ],
        rows: journalRows,
      },
    ],
  };
}

/**
 * Client Reports
 */
export async function aggregateClientReports(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: clients, error } = await fetchClients();
  if (error || !clients) {
    throw new Error(`Failed to fetch clients: ${error?.message || 'Unknown error'}`);
  }

  const { data: loans, error: loanError } = await fetchLoans();
  if (loanError || !loans) {
    throw new Error(`Failed to fetch loans: ${loanError?.message || 'Unknown error'}`);
  }

  // Filter clients by creation date
  const filteredClients = filterByDateRange(clients, dateFrom, dateTo, 'created_at');

  // Client details with loan history
  const clientRows = filteredClients.map((client) => {
    const clientLoans = loans.filter((l) => l.client_id === client.id);
    const totalLoans = clientLoans.length;
    const activeLoans = clientLoans.filter((l) => l.status === 'active').length;
    const totalBorrowed = clientLoans.reduce((sum, l) => sum + l.principal_amount, 0);
    const totalOutstanding = clientLoans.reduce((sum, l) => sum + l.total_outstanding, 0);

    return [
      `${client.first_name} ${client.last_name}`,
      client.email,
      client.main_phone,
      client.address || 'N/A',
      client.status.charAt(0).toUpperCase() + client.status.slice(1),
      totalLoans,
      activeLoans,
      formatCurrency(totalBorrowed),
      formatCurrency(totalOutstanding),
      formatDate(client.created_at),
    ];
  });

  return {
    title: 'Client Reports',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Clients': filteredClients.length,
      'Active Clients': filteredClients.filter((c) => c.status === 'active').length,
      'Inactive Clients': filteredClients.filter((c) => c.status === 'inactive').length,
    },
    tables: [
      {
        title: 'Client Details',
        headers: [
          'Name',
          'Email',
          'Phone',
          'Address',
          'Status',
          'Total Loans',
          'Active Loans',
          'Total Borrowed',
          'Outstanding',
          'Registered Date',
        ],
        rows: clientRows,
      },
    ],
  };
}

/**
 * Disbursement Report
 */
export async function aggregateDisbursementReport(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: loans, error } = await fetchLoans();
  if (error || !loans) {
    throw new Error(`Failed to fetch loans: ${error?.message || 'Unknown error'}`);
  }

  // Filter by disbursement date
  const filteredLoans = loans.filter((loan) => {
    if (!loan.disbursement_date) return false;
    const disbursementDate = new Date(loan.disbursement_date);
    const from = new Date(dateFrom);
    const to = new Date(dateTo);
    to.setHours(23, 59, 59, 999);
    return disbursementDate >= from && disbursementDate <= to;
  });

  // Calculate metrics
  const totalDisbursements = filteredLoans.length;
  const totalAmount = filteredLoans.reduce((sum, loan) => sum + loan.principal_amount, 0);
  const avgDisbursement = totalDisbursements > 0 ? totalAmount / totalDisbursements : 0;

  // Disbursement details
  const disbursementRows = filteredLoans.map((loan) => [
    loan.loan_number,
    `${loan.client.first_name} ${loan.client.last_name}`,
    loan.product.name,
    formatCurrency(loan.principal_amount),
    formatCurrency(loan.total_amount),
    loan.disbursement_method
      ? loan.disbursement_method.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
      : 'N/A',
    formatDate(loan.disbursement_date),
    formatDate(loan.approved_date),
  ]);

  return {
    title: 'Disbursement Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Disbursements': totalDisbursements,
      'Total Amount Disbursed': formatCurrency(totalAmount),
      'Average Disbursement': formatCurrency(avgDisbursement),
    },
    tables: [
      {
        title: 'Disbursement Details',
        headers: [
          'Loan Number',
          'Client Name',
          'Product',
          'Principal Amount',
          'Total Amount',
          'Disbursement Method',
          'Disbursement Date',
          'Approved Date',
        ],
        rows: disbursementRows,
      },
    ],
  };
}

/**
 * Repayment Analysis Report
 */
export async function aggregateRepaymentAnalysis(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: repayments, error } = await fetchRepayments();
  if (error || !repayments) {
    throw new Error(`Failed to fetch repayments: ${error?.message || 'Unknown error'}`);
  }

  // Filter by payment date
  const filteredRepayments = filterByDateRange(repayments, dateFrom, dateTo, 'payment_date');

  // Calculate metrics
  const totalRepayments = filteredRepayments.length;
  const totalAmount = filteredRepayments.reduce((sum, r) => sum + r.amount, 0);
  const totalPrincipal = filteredRepayments.reduce((sum, r) => sum + r.principal_amount, 0);
  const totalInterest = filteredRepayments.reduce((sum, r) => sum + r.interest_amount, 0);
  const totalPenalties = filteredRepayments.reduce((sum, r) => sum + (r.penalty_amount || 0), 0);
  const avgRepayment = totalRepayments > 0 ? totalAmount / totalRepayments : 0;

  // Payment method breakdown (commented out - not currently used in report)
  // const methodBreakdown = filteredRepayments.reduce((acc, r) => {
  //   const method = r.payment_method.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  //   acc[method] = (acc[method] || 0) + 1;
  //   return acc;
  // }, {} as Record<string, number>);

  // Repayment details
  const repaymentRows = filteredRepayments.map((repayment) => [
    repayment.repayment_number,
    repayment.loan.loan_number,
    getClientDisplayName(repayment),
    formatCurrency(repayment.amount),
    formatCurrency(repayment.principal_amount),
    formatCurrency(repayment.interest_amount),
    formatCurrency(repayment.penalty_amount || 0),
    repayment.payment_method.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
    formatDate(repayment.payment_date),
    repayment.status.charAt(0).toUpperCase() + repayment.status.slice(1),
  ]);

  return {
    title: 'Repayment Analysis Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Repayments': totalRepayments,
      'Total Amount': formatCurrency(totalAmount),
      'Total Principal': formatCurrency(totalPrincipal),
      'Total Interest': formatCurrency(totalInterest),
      'Total Penalties': formatCurrency(totalPenalties),
      'Average Repayment': formatCurrency(avgRepayment),
    },
    tables: [
      {
        title: 'Repayment Details',
        headers: [
          'Repayment Number',
          'Loan Number',
          'Client Name',
          'Amount',
          'Principal',
          'Interest',
          'Penalty',
          'Payment Method',
          'Payment Date',
          'Status',
        ],
        rows: repaymentRows,
      },
    ],
  };
}

/**
 * Product Performance Report
 */
export async function aggregateProductPerformance(
  dateFrom: string,
  dateTo: string
): Promise<ReportData> {
  const { data: products, error: productError } = await fetchLoanProducts();
  if (productError || !products) {
    throw new Error(`Failed to fetch products: ${productError?.message || 'Unknown error'}`);
  }

  const { data: loans, error: loanError } = await fetchLoans();
  if (loanError || !loans) {
    throw new Error(`Failed to fetch loans: ${loanError?.message || 'Unknown error'}`);
  }

  // Filter loans by creation date
  const filteredLoans = filterByDateRange(loans, dateFrom, dateTo, 'created_at');

  // Calculate metrics per product
  const productMetrics = products.map((product) => {
    const productLoans = filteredLoans.filter((l) => l.product_id === product.id);
    const totalLoans = productLoans.length;
    const activeLoans = productLoans.filter((l) => l.status === 'active').length;
    const totalPrincipal = productLoans.reduce((sum, l) => sum + l.principal_amount, 0);
    const totalOutstanding = productLoans.reduce((sum, l) => sum + l.total_outstanding, 0);
    const totalPaid = productLoans.reduce((sum, l) => sum + l.total_paid, 0);
    const utilizationRate = product.max_amount > 0 && totalLoans > 0
      ? (totalPrincipal / (product.max_amount * totalLoans)) * 100
      : 0;
    const repaymentRate = totalPrincipal > 0 ? (totalPaid / totalPrincipal) * 100 : 0;

    return {
      product,
      totalLoans,
      activeLoans,
      totalPrincipal,
      totalOutstanding,
      totalPaid,
      utilizationRate,
      repaymentRate,
    };
  });

  // Product performance table
  const productRows = productMetrics.map((metrics) => [
    metrics.product.name,
    metrics.product.code,
    metrics.product.type.charAt(0).toUpperCase() + metrics.product.type.slice(1),
    `${metrics.product.interest_rate}%`,
    formatCurrency(metrics.product.min_amount),
    formatCurrency(metrics.product.max_amount),
    metrics.totalLoans,
    metrics.activeLoans,
    formatCurrency(metrics.totalPrincipal),
    formatCurrency(metrics.totalOutstanding),
    `${metrics.utilizationRate.toFixed(2)}%`,
    `${metrics.repaymentRate.toFixed(2)}%`,
  ]);

  // Calculate overall summary
  const totalProducts = products.length;
  const totalLoans = filteredLoans.length;
  const totalPrincipal = filteredLoans.reduce((sum, l) => sum + l.principal_amount, 0);

  return {
    title: 'Product Performance Report',
    dateRange: { from: dateFrom, to: dateTo },
    summary: {
      'Total Products': totalProducts,
      'Total Loans': totalLoans,
      'Total Principal': formatCurrency(totalPrincipal),
    },
    tables: [
      {
        title: 'Product Performance',
        headers: [
          'Product Name',
          'Code',
          'Type',
          'Interest Rate',
          'Min Amount',
          'Max Amount',
          'Total Loans',
          'Active Loans',
          'Total Principal',
          'Outstanding',
          'Utilization Rate',
          'Repayment Rate',
        ],
        rows: productRows,
      },
    ],
  };
}

/**
 * Get report data aggregator by report ID
 */
export function getReportAggregator(reportId: string): (
  dateFrom: string,
  dateTo: string
) => Promise<ReportData> {
  const aggregators: Record<string, (dateFrom: string, dateTo: string) => Promise<ReportData>> = {
    portfolio_summary: aggregatePortfolioSummary,
    loan_performance: aggregateLoanPerformance,
    collections_overview: aggregateCollectionReport,
    financial_summary: aggregateFinancialSummary,
    client_reports: aggregateClientReports,
    disbursement_register: aggregateDisbursementReport,
    repayment_analysis: aggregateRepaymentAnalysis,
    product_performance: aggregateProductPerformance,
  };

  const aggregator = aggregators[reportId];
  if (!aggregator) {
    throw new Error(`Unknown report ID: ${reportId}`);
  }

  return aggregator;
}
