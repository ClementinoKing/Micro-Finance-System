import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileBarChart, FileText, X } from 'lucide-react';
import type { ReportDefinition } from '@/lib/reports';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';

interface ReportCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  reports: ReportDefinition[];
  onSelectReport: (report: ReportDefinition) => void;
}

function getCategoryLabel(category: ReportDefinition['category']): string {
  const labels: Record<ReportDefinition['category'], string> = {
    portfolio: 'Portfolio',
    performance: 'Performance',
    collection: 'Collections',
    financial: 'Financial',
  };
  return labels[category];
}

export function ReportCatalogModal({
  isOpen,
  onClose,
  reports,
  onSelectReport,
}: ReportCatalogModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-6xl max-h-[95dvh] overflow-hidden shadow-lg sm:max-h-[90vh]">
        <CardHeader className="border-b">
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle>Create Report</CardTitle>
              <CardDescription>Select a report type and generate a PDF export</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-4 md:p-6 overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reports.map((report) => (
              <Card key={report.code} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileBarChart className="h-5 w-5 text-primary" />
                      <CardTitle className="text-lg">{report.name}</CardTitle>
                    </div>
                    <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground whitespace-nowrap">
                      {getCategoryLabel(report.category)}
                    </span>
                  </div>
                  <CardDescription className="mt-2">{report.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-between">
                  <div className="text-sm text-muted-foreground mb-4">
                    Export format: <span className="font-medium text-foreground">PDF</span>
                  </div>
                  <Button
                    className="w-full"
                    onClick={() => {
                      onSelectReport(report);
                    }}
                  >
                    <FileText className="h-4 w-4 mr-2" />
                    Generate PDF
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
