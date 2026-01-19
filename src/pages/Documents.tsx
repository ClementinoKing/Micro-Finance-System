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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  exportToCSV,
  getNextSortDirection,
  type SortConfig,
} from '@/lib/utils';
import {
  Download,
  Trash2,
  Upload,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  X,
  File,
} from 'lucide-react';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import type { Document } from '@/lib/documents';
import { fetchAllDocuments, deleteDocument, getDocumentUrl } from '@/lib/documents';
import { ConfirmModal } from '@/components/ConfirmModal';

type FilterDocumentType = 'all' | Document['document_type'];
type FilterEntityType = 'all' | Document['entity_type'];

// Utility functions
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function getDocumentTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    id: 'National ID',
    payslip: 'Payslip',
    verification: 'Verification',
    psm: 'PSM',
    business_certificate: 'Business Certificate',
    bank_statement: 'Bank Statement',
    lpo: 'LPO',
    mou: 'MOU',
    collateral: 'Collateral',
    loan_application_form: 'Loan Application Form',
    facility_offer_letter: 'Facility Offer Letter',
    loan_agreement_form: 'Loan Agreement Form',
    loan_acknowledgement_form: 'Loan Acknowledgement Form',
    pledge_of_surety: 'Pledge of Surety',
    other: 'Other',
  };
  return labels[type] || type;
}

function getIdTypeLabel(idType: string | null | undefined): string {
  if (!idType) return 'N/A';
  const labels: Record<string, string> = {
    national_id: 'National ID',
    passport: 'Passport',
    drivers_license: "Driver's License",
  };
  return labels[idType] || idType;
}

function getEntityTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    client: 'Client',
    application: 'Application',
    loan: 'Loan',
  };
  return labels[type] || type;
}

export default function Documents() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [documentTypeFilter, setDocumentTypeFilter] = useState<FilterDocumentType>('all');
  const [entityTypeFilter, setEntityTypeFilter] = useState<FilterEntityType>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<Document> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(10);

  // Modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingDocument, setDeletingDocument] = useState<Document | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await fetchAllDocuments();
      if (error) {
        throw new Error(error.message || 'Failed to load documents');
      }
      setDocuments(data || []);
    } catch (err: any) {
      setError(err.message || 'An error occurred while loading documents');
      setDocuments([]);
      toast.error('Failed to load documents');
    } finally {
      setLoading(false);
    }
  };

  // Filter documents
  const filteredDocuments = useMemo(() => {
    let filtered = documents;

    // Document type filter
    if (documentTypeFilter !== 'all') {
      filtered = filtered.filter((doc) => doc.document_type === documentTypeFilter);
    }

    // Entity type filter
    if (entityTypeFilter !== 'all') {
      filtered = filtered.filter((doc) => doc.entity_type === entityTypeFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (doc) =>
          doc.name.toLowerCase().includes(query) ||
          doc.file_name.toLowerCase().includes(query) ||
          (doc.description && doc.description.toLowerCase().includes(query))
      );
    }

    return filtered;
  }, [documents, documentTypeFilter, entityTypeFilter, searchQuery]);

  // Sort documents
  const sortedDocuments = useMemo(() => {
    if (!sortConfig) return filteredDocuments;

    return [...filteredDocuments].sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof Document];
      let bValue: any = b[sortConfig.key as keyof Document];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        const comparison = aValue.localeCompare(bValue);
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      return 0;
    });
  }, [filteredDocuments, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedDocuments.length / itemsPerPage);
  const paginatedDocuments = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedDocuments.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedDocuments, currentPage, itemsPerPage]);

  const handleSort = (key: keyof Document) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleExport = () => {
    const exportData = paginatedDocuments.map((doc) => ({
      'Document Name': doc.name,
      'Type': getDocumentTypeLabel(doc.document_type),
      'Entity Type': getEntityTypeLabel(doc.entity_type),
      'Entity ID': doc.entity_id,
      'File Name': doc.file_name,
      'File Size': formatFileSize(doc.file_size),
      'Upload Date': formatDate(doc.created_at),
    }));

    exportToCSV(exportData, `documents-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const handleDelete = (document: Document) => {
    setDeletingDocument(document);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingDocument) return;

    setIsDeleting(true);
    try {
      const { error } = await deleteDocument(deletingDocument.id);
      if (error) {
        throw new Error(error.message || 'Failed to delete document');
      }
      toast.success('Document deleted successfully');
      setIsDeleteModalOpen(false);
      setDeletingDocument(null);
      loadData();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete document');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDownload = async (document: Document) => {
    try {
      const url = await getDocumentUrl(document.file_path);
      if (url) {
        // Open in new tab for download
        window.open(url, '_blank');
        toast.success(`Downloading ${document.name}...`);
      } else {
        toast.error('Failed to get document URL');
      }
    } catch (error) {
      toast.error('Failed to download document');
    }
  };

  const clearFilters = () => {
    setDocumentTypeFilter('all');
    setEntityTypeFilter('all');
    setSearchQuery('');
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [documentTypeFilter, entityTypeFilter, searchQuery]);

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
            Documents
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Manage and view all documents
          </p>
        </div>
        <Button>
          <Upload className="h-4 w-4 mr-2" />
          Upload Document
        </Button>
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {/* Filters and Actions Bar */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="flex-1">
          <Input
            placeholder="Search by document name, file name, or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <Select value={documentTypeFilter} onValueChange={(value) => setDocumentTypeFilter(value as FilterDocumentType)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Document Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="id">National ID</SelectItem>
            <SelectItem value="payslip">Payslip</SelectItem>
            <SelectItem value="verification">Verification</SelectItem>
            <SelectItem value="psm">PSM</SelectItem>
            <SelectItem value="business_certificate">Business Certificate</SelectItem>
            <SelectItem value="bank_statement">Bank Statement</SelectItem>
            <SelectItem value="lpo">LPO</SelectItem>
            <SelectItem value="mou">MOU</SelectItem>
            <SelectItem value="collateral">Collateral</SelectItem>
            <SelectItem value="loan_application_form">Loan Application Form</SelectItem>
            <SelectItem value="facility_offer_letter">Facility Offer Letter</SelectItem>
            <SelectItem value="loan_agreement_form">Loan Agreement Form</SelectItem>
            <SelectItem value="loan_acknowledgement_form">Loan Acknowledgement Form</SelectItem>
            <SelectItem value="pledge_of_surety">Pledge of Surety</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>
        <Select value={entityTypeFilter} onValueChange={(value) => setEntityTypeFilter(value as FilterEntityType)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Entity Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Entities</SelectItem>
            <SelectItem value="client">Client</SelectItem>
            <SelectItem value="application">Application</SelectItem>
            <SelectItem value="loan">Loan</SelectItem>
          </SelectContent>
        </Select>
        {(documentTypeFilter !== 'all' || entityTypeFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
          <Download className="h-4 w-4 mr-2" />
          Export
        </Button>
      </div>

      {/* Documents Table */}
      <Card>
        <CardHeader>
          <CardTitle>Documents</CardTitle>
          <CardDescription>
            {sortedDocuments.length} document{sortedDocuments.length !== 1 ? 's' : ''} found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedDocuments.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <File className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No documents found</p>
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('name')}
                        className="h-8 -ml-3"
                      >
                        Document Name
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('document_type')}
                        className="h-8 -ml-3"
                      >
                        Type
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('entity_type')}
                        className="h-8 -ml-3"
                      >
                        Entity
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>ID Type</TableHead>
                    <TableHead>Expiry Date</TableHead>
                    <TableHead>File Size</TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('created_at')}
                        className="h-8 -ml-3"
                      >
                        Upload Date
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedDocuments.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <File className="h-4 w-4 text-muted-foreground" />
                          {doc.name}
                        </div>
                      </TableCell>
                      <TableCell>
                        {getDocumentTypeLabel(doc.document_type)}
                      </TableCell>
                      <TableCell>
                        <span className="text-sm">
                          {getEntityTypeLabel(doc.entity_type)} ({doc.entity_id.slice(0, 8)}...)
                        </span>
                      </TableCell>
                      <TableCell>
                        {doc.document_type === 'id' ? getIdTypeLabel(doc.id_type) : 'N/A'}
                      </TableCell>
                      <TableCell>
                        {doc.expiry_date ? formatDate(doc.expiry_date) : 'N/A'}
                      </TableCell>
                      <TableCell>{formatFileSize(doc.file_size)}</TableCell>
                      <TableCell>{formatDate(doc.created_at)}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDownload(doc)}
                            title="Download"
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(doc)}
                            title="Delete"
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4">
                  <div className="text-sm text-muted-foreground">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to{' '}
                    {Math.min(currentPage * itemsPerPage, sortedDocuments.length)} of{' '}
                    {sortedDocuments.length} documents
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <div className="text-sm">
                      Page {currentPage} of {totalPages}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingDocument(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Document"
        message={`Are you sure you want to delete "${deletingDocument?.name}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}

