import { useEffect, useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus } from 'lucide-react';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';
import { toast } from '@/lib/toast';
import { ReportGenerateModal } from '@/components/ReportGenerateModal';
import { ReportCatalogModal } from '@/components/ReportCatalogModal';
import { generateReportDocument } from '@/lib/reportGenerator';
import {
  REPORT_DEFINITIONS,
  createGeneratedReportRecord,
  fetchGeneratedReports,
  type GeneratedReportRecord,
  type ReportDefinition,
} from '@/lib/reports';

function formatDateTime(dateString: string | null | undefined): string {
  if (!dateString) return 'Never';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    portfolio: 'Portfolio',
    performance: 'Performance',
    collection: 'Collections',
    financial: 'Financial',
  };
  return labels[category] || category;
}

function formatDateOnly(dateString: string): string {
  const date = new Date(`${dateString}T00:00:00`);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export default function Reports() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatedReports, setGeneratedReports] = useState<GeneratedReportRecord[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);
  const [totalItems, setTotalItems] = useState(0);

  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [generatingReport, setGeneratingReport] = useState<ReportDefinition | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    loadData();
  }, [currentPage]);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: historyError, total } = await fetchGeneratedReports({
        page: currentPage,
        pageSize: itemsPerPage,
      });
      if (historyError) {
        setError(historyError.message || 'Failed to load reports history');
        setGeneratedReports([]);
        setTotalItems(0);
      } else {
        setGeneratedReports(data || []);
        setTotalItems(total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setGeneratedReports([]);
      setTotalItems(0);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectReport = (report: ReportDefinition) => {
    setIsCatalogModalOpen(false);
    setGeneratingReport(report);
    setIsGenerateModalOpen(true);
  };

  const handleGenerateConfirm = async (params: {
    dateRange: { from: string; to: string };
    format: 'pdf';
  }) => {
    if (!generatingReport) return;

    setIsGenerating(true);
    try {
      const result = await generateReportDocument({
        report: generatingReport,
        dateRange: params.dateRange,
        format: 'pdf',
      });

      if (!result.success) {
        toast.error(result.error || 'Failed to generate report');
        return;
      }

      const fallbackFileName = `${generatingReport.code}-${params.dateRange.from}-${params.dateRange.to}.pdf`;
      const fileName = result.fileName || fallbackFileName;

      const { error: historyError } = await createGeneratedReportRecord({
        report: generatingReport,
        dateFrom: params.dateRange.from,
        dateTo: params.dateRange.to,
        fileName,
      });

      if (historyError) {
        toast.error(historyError.message || 'Report generated, but failed to save history');
      } else {
        toast.success(`${generatingReport.name} generated successfully`);
      }

      setIsGenerateModalOpen(false);
      setGeneratingReport(null);
      setCurrentPage(1);
      await loadData();
    } catch (genError: any) {
      console.error('Report generation error:', genError);
      toast.error(genError.message || 'Failed to generate report');
    } finally {
      setIsGenerating(false);
    }
  };

  const totalPages = Math.ceil(totalItems / itemsPerPage);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Reports</h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Generate high-value operational reports (PDF) and review report history
          </p>
        </div>
        <Button onClick={() => setIsCatalogModalOpen(true)} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Create Report
        </Button>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Generated Reports</CardTitle>
          <CardDescription>History of generated PDFs ({totalItems})</CardDescription>
        </CardHeader>
        <CardContent>
          {generatedReports.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">No generated reports yet</div>
          ) : (
            <div className="rounded-md border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Generated At</TableHead>
                    <TableHead>Report</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Format</TableHead>
                    <TableHead>Generated By</TableHead>
                    <TableHead>File Name</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {generatedReports.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="whitespace-nowrap">{formatDateTime(item.generated_at)}</TableCell>
                      <TableCell>{item.report_name}</TableCell>
                      <TableCell>{getCategoryLabel(item.category)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDateOnly(item.date_from)} - {formatDateOnly(item.date_to)}
                      </TableCell>
                      <TableCell className="uppercase">{item.format}</TableCell>
                      <TableCell>{item.generated_by_name || 'System'}</TableCell>
                      <TableCell className="font-mono text-xs">{item.file_name}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="mt-4"
          />
        </CardContent>
      </Card>

      <ReportCatalogModal
        isOpen={isCatalogModalOpen}
        onClose={() => setIsCatalogModalOpen(false)}
        reports={REPORT_DEFINITIONS}
        onSelectReport={handleSelectReport}
      />

      {generatingReport && (
        <ReportGenerateModal
          isOpen={isGenerateModalOpen}
          onClose={() => {
            setIsGenerateModalOpen(false);
            setGeneratingReport(null);
          }}
          onConfirm={handleGenerateConfirm}
          report={generatingReport}
          isLoading={isGenerating}
        />
      )}
    </div>
  );
}
