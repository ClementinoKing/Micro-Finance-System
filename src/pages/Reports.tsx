import { useState, useMemo, useEffect } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  FileBarChart,
  FileText,
  Calendar,
  X,
  Search,
} from 'lucide-react';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { mockReports, type Report } from '@/data/mockReportsData';
import { ReportGenerateModal } from '@/components/ReportGenerateModal';
import { generateReportDocument } from '@/lib/reportGenerator';

type FilterCategory = 'all' | Report['category'];

function formatDate(dateString: string | null | undefined): string {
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
    collection: 'Collection',
    financial: 'Financial',
    client: 'Client',
  };
  return labels[category] || category;
}

export default function Reports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [categoryFilter, setCategoryFilter] = useState<FilterCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modal state
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [generatingReport, setGeneratingReport] = useState<Report | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      // Simulate API call with mock data
      await new Promise(resolve => setTimeout(resolve, 500));
      setReports(mockReports);
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter reports
  const filteredReports = useMemo(() => {
    let filtered = reports;

    // Category filter
    if (categoryFilter !== 'all') {
      filtered = filtered.filter((report) => report.category === categoryFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (report) =>
          report.name.toLowerCase().includes(query) ||
          report.description.toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [reports, categoryFilter, searchQuery]);

  const handleGenerate = (report: Report) => {
    setGeneratingReport(report);
    setIsGenerateModalOpen(true);
  };

  const handleGenerateConfirm = async (params: {
    dateRange: { from: string; to: string };
    format: 'pdf' | 'csv' | 'excel';
    filters?: Record<string, any>;
  }) => {
    if (!generatingReport) return;

    setIsGenerating(true);
    try {
      const result = await generateReportDocument({
        report: generatingReport,
        dateRange: params.dateRange,
        format: params.format,
        filters: params.filters,
      });

      if (result.success) {
        toast.success(`${generatingReport.name} generated successfully`);
        setIsGenerateModalOpen(false);
        setGeneratingReport(null);
        // Update last_generated timestamp in local state
        setReports((prevReports) =>
          prevReports.map((r) =>
            r.id === generatingReport.id
              ? { ...r, last_generated: new Date().toISOString() }
              : r
          )
        );
      } else {
        toast.error(result.error || 'Failed to generate report');
      }
    } catch (error: any) {
      console.error('Report generation error:', error);
      toast.error(error.message || 'Failed to generate report');
    } finally {
      setIsGenerating(false);
    }
  };

  const clearFilters = () => {
    setCategoryFilter('all');
    setSearchQuery('');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            Reports
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Generate and download various reports
          </p>
        </div>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search reports..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9 pl-9"
          />
        </div>
        <Select value={categoryFilter} onValueChange={(value) => setCategoryFilter(value as FilterCategory)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            <SelectItem value="portfolio">Portfolio</SelectItem>
            <SelectItem value="performance">Performance</SelectItem>
            <SelectItem value="collection">Collection</SelectItem>
            <SelectItem value="financial">Financial</SelectItem>
            <SelectItem value="client">Client</SelectItem>
          </SelectContent>
        </Select>
        {(categoryFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Reports Grid */}
      {filteredReports.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <div className="text-center py-12 text-muted-foreground">
              <FileBarChart className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No reports found</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredReports.map((report) => (
            <Card key={report.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <FileBarChart className="h-5 w-5 text-primary" />
                    <CardTitle className="text-lg">{report.name}</CardTitle>
                  </div>
                  <span className="text-xs px-2 py-1 rounded-full bg-muted text-muted-foreground">
                    {getCategoryLabel(report.category)}
                  </span>
                </div>
                <CardDescription className="mt-2">
                  {report.description}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col justify-between">
                <div className="space-y-2 mb-4">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar className="h-4 w-4" />
                    <span>Last generated: {formatDate(report.last_generated)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">Export formats:</span>
                    <div className="flex gap-1">
                      {report.export_formats.map((format) => (
                        <span
                          key={format}
                          className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground uppercase"
                        >
                          {format}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <Button
                  onClick={() => handleGenerate(report)}
                  className="w-full"
                >
                  <FileText className="h-4 w-4 mr-2" />
                  Generate Report
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Generate Report Modal */}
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

