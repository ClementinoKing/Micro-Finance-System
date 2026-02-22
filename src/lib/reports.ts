import { getCurrentUserNetworkAware, supabase } from './supabase';

export type ReportCategory = 'portfolio' | 'performance' | 'collection' | 'financial';

export interface ReportDefinition {
  code:
    | 'portfolio_summary'
    | 'disbursement_register'
    | 'repayment_analysis'
    | 'collections_overview'
    | 'financial_summary'
    | 'product_performance';
  name: string;
  description: string;
  category: ReportCategory;
}

export interface GeneratedReportRecord {
  id: string;
  report_code: ReportDefinition['code'];
  report_name: string;
  category: ReportCategory;
  date_from: string;
  date_to: string;
  format: 'pdf';
  file_name: string;
  generated_by_user_id: string | null;
  generated_by_name: string | null;
  generated_at: string;
}

export interface FetchGeneratedReportsOptions {
  page?: number;
  pageSize?: number;
}

// Focused, operationally-useful reports for this lending system.
export const REPORT_DEFINITIONS: ReportDefinition[] = [
  {
    code: 'portfolio_summary',
    name: 'Portfolio Summary',
    description: 'Portfolio size, active/defaulted mix, outstanding and collection rate.',
    category: 'portfolio',
  },
  {
    code: 'disbursement_register',
    name: 'Disbursement Register',
    description: 'All disbursed loans with method, amount, and disbursement timeline.',
    category: 'portfolio',
  },
  {
    code: 'repayment_analysis',
    name: 'Repayment Analysis',
    description: 'Repayment flow split by principal, interest, penalties, and payment behavior.',
    category: 'performance',
  },
  {
    code: 'collections_overview',
    name: 'Collections Overview',
    description: 'Overdue pipeline, priority segmentation, and current collections pressure.',
    category: 'collection',
  },
  {
    code: 'financial_summary',
    name: 'Financial Summary',
    description: 'Posted journal-based disbursement, repayments, and net cash flow picture.',
    category: 'financial',
  },
  {
    code: 'product_performance',
    name: 'Product Performance',
    description: 'Per-product utilization, outstanding balance, and repayment performance.',
    category: 'performance',
  },
];

export function getReportDefinitionByCode(
  code: string
): ReportDefinition | undefined {
  return REPORT_DEFINITIONS.find((report) => report.code === code);
}

export async function fetchGeneratedReports(options?: FetchGeneratedReportsOptions): Promise<{
  data: GeneratedReportRecord[] | null;
  error: any;
  total: number;
}> {
  try {
    const page = Math.max(1, options?.page || 1);
    const pageSize = Math.max(1, Math.min(100, options?.pageSize || 10));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const { data, error, count } = await supabase
      .from('reports')
      .select(
        'id,report_code,report_name,category,date_from,date_to,format,file_name,generated_by_user_id,generated_at,generated_by_user:users!reports_generated_by_user_id_fkey(name)',
        { count: 'exact' }
      )
      .order('generated_at', { ascending: false })
      .range(from, to);

    if (error) return { data: null, error, total: 0 };

    const rows = (data || []).map((item: any) => ({
      id: item.id,
      report_code: item.report_code,
      report_name: item.report_name,
      category: item.category,
      date_from: item.date_from,
      date_to: item.date_to,
      format: item.format,
      file_name: item.file_name,
      generated_by_user_id: item.generated_by_user_id,
      generated_by_name: item.generated_by_user?.name || null,
      generated_at: item.generated_at,
    })) as GeneratedReportRecord[];

    return { data: rows, error: null, total: count || 0 };
  } catch (error) {
    return { data: null, error, total: 0 };
  }
}

export async function createGeneratedReportRecord(params: {
  report: ReportDefinition;
  dateFrom: string;
  dateTo: string;
  fileName: string;
}): Promise<{ error: any }> {
  try {
    const { user } = await getCurrentUserNetworkAware();

    const { error } = await supabase.from('reports').insert({
      report_code: params.report.code,
      report_name: params.report.name,
      category: params.report.category,
      date_from: params.dateFrom,
      date_to: params.dateTo,
      format: 'pdf',
      file_name: params.fileName,
      generated_by_user_id: user?.id || null,
    });

    return { error };
  } catch (error) {
    return { error };
  }
}
