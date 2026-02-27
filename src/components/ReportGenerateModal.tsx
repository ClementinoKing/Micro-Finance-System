import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Input
} from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { X } from 'lucide-react';
import type { ReportDefinition } from '@/lib/reports';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';

interface ReportGenerateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (params: {
    dateRange: { from: string; to: string };
    format: 'pdf';
    filters?: Record<string, any>;
  }) => void | Promise<void>;
  report: ReportDefinition;
  isLoading?: boolean;
}

export function ReportGenerateModal({
  isOpen,
  onClose,
  onConfirm,
  report,
  isLoading = false,
}: ReportGenerateModalProps) {
  const [dateFrom, setDateFrom] = useState(
    new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0]
  );
  const [dateTo, setDateTo] = useState(
    new Date().toISOString().split('T')[0]
  );

  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  const handleConfirm = async () => {
    try {
      await onConfirm({
        dateRange: {
          from: dateFrom,
          to: dateTo,
        },
        format: 'pdf',
      });
    } catch (error) {
      // Error is handled by the parent component
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-md max-h-[95dvh] overflow-hidden shadow-lg sm:max-h-[90vh]">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Generate {report.name}</CardTitle>
              <CardDescription>
                Configure report parameters and export format
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8"
              disabled={isLoading}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Date Range */}
          <div className="space-y-2">
            <Label>Date Range</Label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
              <div>
                <Label htmlFor="date-from" className="text-xs text-muted-foreground">
                  From
                </Label>
                <Input
                  id="date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  disabled={isLoading}
                />
              </div>
              <div>
                <Label htmlFor="date-to" className="text-xs text-muted-foreground">
                  To
                </Label>
                <Input
                  id="date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  disabled={isLoading}
                />
              </div>
            </div>
          </div>

          {/* Export Format */}
          <div className="space-y-2">
            <Label>Export Format</Label>
            <Input value="PDF" disabled />
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row">
            <Button
              variant="outline"
              onClick={onClose}
              disabled={isLoading}
              className="w-full sm:flex-1"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={isLoading || !dateFrom || !dateTo}
              className="w-full sm:flex-1"
            >
              {isLoading ? (
                <>
                  <div className="h-4 w-4 mr-2 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Generating...
                </>
              ) : (
                'Generate Report'
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
