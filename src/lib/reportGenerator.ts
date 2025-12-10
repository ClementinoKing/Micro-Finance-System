import { generateReport, type ReportData } from './documentGenerators';
import { getReportAggregator } from './reportDataAggregators';
import type { Report } from '@/data/mockReportsData';

export interface GenerateReportParams {
  report: Report;
  dateRange: { from: string; to: string };
  format: 'pdf' | 'csv' | 'excel';
  filters?: Record<string, any>;
}

/**
 * Generate a report document
 */
export async function generateReportDocument(
  params: GenerateReportParams
): Promise<{ success: boolean; error?: string }> {
  try {
    const { report, dateRange, format } = params;

    // Get the appropriate data aggregator for this report
    const aggregator = getReportAggregator(report.id);

    // Aggregate the data
    const reportData: ReportData = await aggregator(dateRange.from, dateRange.to);

    // Generate filename
    const reportName = report.name.replace(/\s+/g, '-');
    const dateFromStr = dateRange.from.replace(/-/g, '');
    const dateToStr = dateRange.to.replace(/-/g, '');
    const extension = format === 'excel' ? 'xlsx' : format;
    const filename = `${reportName}-${dateFromStr}-${dateToStr}.${extension}`;

    // Generate the document
    generateReport(reportData, format, filename);

    return { success: true };
  } catch (error: any) {
    console.error('Error generating report:', error);
    return {
      success: false,
      error: error.message || 'Failed to generate report',
    };
  }
}
