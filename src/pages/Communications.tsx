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
  Eye,
  Download,
  Send,
  ArrowUpDown,
  X,
  Mail,
  MessageSquare,
  Phone,
  User,
  FileText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';
import {
  fetchClientCommunications,
  type ClientCommunicationWithRelations,
} from '@/lib/clientCommunications';
import { SendCommunicationModal } from '@/components/SendCommunicationModal';

type FilterCommunicationType = 'all' | ClientCommunicationWithRelations['communication_type'];
type FilterDirection = 'all' | ClientCommunicationWithRelations['direction'];

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
      <path d="M13.601 2.326A7.854 7.854 0 0 0 8.034 0C3.668 0 .125 3.542.125 7.906a7.88 7.88 0 0 0 1.07 3.994L0 16l4.203-1.102a7.92 7.92 0 0 0 3.83.975h.002c4.366 0 7.909-3.542 7.909-7.906a7.87 7.87 0 0 0-2.343-5.641ZM8.036 14.54a6.61 6.61 0 0 1-3.37-.923l-.242-.145-2.495.654.666-2.433-.157-.25a6.58 6.58 0 0 1-1.013-3.507c0-3.64 2.965-6.605 6.612-6.605a6.56 6.56 0 0 1 4.676 1.94 6.56 6.56 0 0 1 1.936 4.675c-.001 3.64-2.966 6.594-6.613 6.594Zm3.615-4.934c-.197-.099-1.168-.576-1.35-.642-.181-.066-.313-.099-.445.099-.132.197-.511.642-.627.775-.116.132-.23.148-.428.05-.197-.1-.833-.307-1.587-.981-.586-.522-.982-1.168-1.098-1.366-.115-.197-.012-.303.087-.401.089-.088.197-.23.296-.345.099-.116.132-.198.198-.33.066-.132.033-.247-.017-.346-.05-.099-.445-1.074-.61-1.47-.16-.387-.323-.334-.445-.34l-.379-.006a.73.73 0 0 0-.527.247c-.181.198-.692.676-.692 1.65 0 .972.709 1.911.808 2.043.099.132 1.397 2.135 3.385 2.992.473.204.842.325 1.13.416.475.151.907.129 1.249.078.38-.056 1.168-.477 1.333-.937.165-.461.165-.857.116-.938-.05-.082-.182-.132-.379-.231Z" />
    </svg>
  );
}

// Utility functions
function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getCommunicationTypeIcon(type: string) {
  switch (type) {
    case 'email':
      return Mail;
    case 'sms':
      return MessageSquare;
    case 'whatsapp':
      return WhatsAppIcon;
    case 'phone':
      return Phone;
    case 'in_person':
      return User;
    case 'letter':
      return FileText;
    default:
      return MessageSquare;
  }
}

function getCommunicationTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    email: 'Email',
    sms: 'SMS',
    whatsapp: 'WhatsApp',
    phone: 'Phone',
    in_person: 'In Person',
    letter: 'Letter',
  };
  return labels[type] || type;
}

function getDirectionBadgeColor(direction: string): string {
  switch (direction) {
    case 'inbound':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    case 'outbound':
      return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
  }
}

// Helper function to determine if communication was sent (for outbound communications)
function getSentStatus(communication: ClientCommunicationWithRelations): { label: string; color: string } {
  if (communication.direction === 'outbound') {
    if (communication.sent_at) {
      return {
        label: 'Sent',
        color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      };
    } else {
      return {
        label: 'Pending',
        color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      };
    }
  } else {
    return {
      label: 'Received',
      color: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    };
  }
}

export default function Communications() {
  const [communications, setCommunications] = useState<ClientCommunicationWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [communicationTypeFilter, setCommunicationTypeFilter] = useState<FilterCommunicationType>('all');
  const [directionFilter, setDirectionFilter] = useState<FilterDirection>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Sorting state
  const [sortConfig, setSortConfig] = useState<SortConfig<ClientCommunicationWithRelations> | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // View detail state
  const [viewingCommunication, setViewingCommunication] = useState<ClientCommunicationWithRelations | null>(null);
  
  // Modal state
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);

  // Load data
  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await fetchClientCommunications();
      if (error) {
        setError(error.message || 'Failed to load communications');
        setCommunications([]);
      } else {
        setCommunications(data || []);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred');
      setCommunications([]);
    } finally {
      setLoading(false);
    }
  };

  // Filter communications
  const filteredCommunications = useMemo(() => {
    let filtered = communications;

    // Communication type filter
    if (communicationTypeFilter !== 'all') {
      filtered = filtered.filter((comm) => comm.communication_type === communicationTypeFilter);
    }

    // Direction filter
    if (directionFilter !== 'all') {
      filtered = filtered.filter((comm) => comm.direction === directionFilter);
    }

    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (comm) =>
          comm.client_name.toLowerCase().includes(query) ||
          (comm.subject && comm.subject.toLowerCase().includes(query)) ||
          comm.message.toLowerCase().includes(query) ||
          (comm.loan_number && comm.loan_number.toLowerCase().includes(query))
      );
    }

    return filtered;
  }, [communications, communicationTypeFilter, directionFilter, searchQuery]);

  // Sort communications
  const sortedCommunications = useMemo(() => {
    if (!sortConfig) {
      // Default sort: created_at descending
      return [...filteredCommunications].sort((a, b) => {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    return [...filteredCommunications].sort((a, b) => {
      let aValue: any = a[sortConfig.key as keyof ClientCommunicationWithRelations];
      let bValue: any = b[sortConfig.key as keyof ClientCommunicationWithRelations];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        const comparison = aValue.localeCompare(bValue);
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      // Handle dates
      if (aValue instanceof Date || typeof aValue === 'string') {
        const aDate = new Date(aValue).getTime();
        const bDate = new Date(bValue).getTime();
        const comparison = aDate - bDate;
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      }

      return 0;
    });
  }, [filteredCommunications, sortConfig]);

  // Pagination
  const totalPages = Math.ceil(sortedCommunications.length / itemsPerPage);
  const paginatedCommunications = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return sortedCommunications.slice(startIndex, startIndex + itemsPerPage);
  }, [sortedCommunications, currentPage, itemsPerPage]);

  useEffect(() => {
    if (totalPages === 0) {
      setCurrentPage(1);
      return;
    }
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleSort = (key: keyof ClientCommunicationWithRelations) => {
    const newDirection = getNextSortDirection(sortConfig?.direction ?? null);
    setSortConfig(newDirection ? { key, direction: newDirection } : null);
  };

  const handleExport = () => {
    const exportData = paginatedCommunications.map((comm) => {
      const sentStatus = getSentStatus(comm);
      return {
        'Client': comm.client_name,
        'Type': getCommunicationTypeLabel(comm.communication_type),
        'Direction': comm.direction === 'inbound' ? 'Inbound' : 'Outbound',
        'Subject': comm.subject || 'N/A',
        'Date': formatDate(comm.created_at),
        'Sent At': formatDate(comm.sent_at),
        'Status': sentStatus.label,
        'Loan Number': comm.loan_number || 'N/A',
        'Created By': comm.created_by_user_name || 'N/A',
      };
    });

    exportToCSV(exportData, `communications-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const clearFilters = () => {
    setCommunicationTypeFilter('all');
    setDirectionFilter('all');
    setSearchQuery('');
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [communicationTypeFilter, directionFilter, searchQuery]);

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
            Communications
          </h1>
          <p className="text-sm md:text-base text-muted-foreground">
            View and manage client communications
          </p>
        </div>
        <Button onClick={() => setIsSendModalOpen(true)}>
          <Send className="h-4 w-4 mr-2" />
          Send Communication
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
            placeholder="Search by client name, subject, message, or loan number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <Select value={communicationTypeFilter} onValueChange={(value) => setCommunicationTypeFilter(value as FilterCommunicationType)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="email">Email</SelectItem>
            <SelectItem value="sms">SMS</SelectItem>
            <SelectItem value="whatsapp">WhatsApp</SelectItem>
            <SelectItem value="phone">Phone</SelectItem>
            <SelectItem value="in_person">In Person</SelectItem>
            <SelectItem value="letter">Letter</SelectItem>
          </SelectContent>
        </Select>
        <Select value={directionFilter} onValueChange={(value) => setDirectionFilter(value as FilterDirection)}>
          <SelectTrigger className="w-[180px] h-9">
            <SelectValue placeholder="Direction" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Directions</SelectItem>
            <SelectItem value="inbound">Inbound</SelectItem>
            <SelectItem value="outbound">Outbound</SelectItem>
          </SelectContent>
        </Select>
        <Select value={String(itemsPerPage)} onValueChange={(value) => setItemsPerPage(Number(value))}>
          <SelectTrigger className="w-[160px] h-9">
            <SelectValue placeholder="Rows" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="10">10 / page</SelectItem>
            <SelectItem value="25">25 / page</SelectItem>
            <SelectItem value="50">50 / page</SelectItem>
            <SelectItem value="100">100 / page</SelectItem>
          </SelectContent>
        </Select>
        {(communicationTypeFilter !== 'all' || directionFilter !== 'all' || searchQuery) && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9">
            <X className="h-4 w-4" />
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={handleExport} className="h-9">
          <Download className="h-4 w-4 mr-2" />
          Export
        </Button>
      </div>

      {/* Communications Table */}
      <Card>
        <CardHeader>
          <CardTitle>Communication History</CardTitle>
          <CardDescription>
            {sortedCommunications.length} communication{sortedCommunications.length !== 1 ? 's' : ''} found
          </CardDescription>
        </CardHeader>
        <CardContent>
          {paginatedCommunications.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No communications found</p>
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
                        onClick={() => handleSort('client_name')}
                        className="h-8 -ml-3"
                      >
                        Client
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('communication_type')}
                        className="h-8"
                      >
                        Type
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('direction')}
                        className="h-8 -ml-3"
                      >
                        Direction
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>Subject</TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('created_at')}
                        className="h-8 -ml-3"
                      >
                        Date
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleSort('sent_at')}
                        className="h-8 -ml-3"
                      >
                        Sent At
                        <ArrowUpDown className="ml-2 h-3 w-3" />
                      </Button>
                    </TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedCommunications.map((comm) => {
                    const Icon = getCommunicationTypeIcon(comm.communication_type);
                    return (
                      <TableRow key={comm.id}>
                        <TableCell>
                          <div>
                            <div className="font-medium">{comm.client_name}</div>
                            {comm.loan_number && (
                              <div className="text-sm text-muted-foreground">
                                {comm.loan_number}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <div
                            className="flex items-center justify-center"
                            title={getCommunicationTypeLabel(comm.communication_type)}
                          >
                            <Icon className="h-4 w-4 text-muted-foreground" />
                          </div>
                        </TableCell>
                        <TableCell>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                              getDirectionBadgeColor(comm.direction)
                            )}
                          >
                            {comm.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                          </span>
                        </TableCell>
                        <TableCell>
                          {comm.subject || (
                            <span className="text-muted-foreground italic">No subject</span>
                          )}
                        </TableCell>
                        <TableCell>{formatDate(comm.created_at)}</TableCell>
                        <TableCell>
                          {comm.sent_at ? (
                            <span className="text-sm text-muted-foreground">
                              {formatDate(comm.sent_at)}
                            </span>
                          ) : (
                            <span className="text-sm text-muted-foreground italic">Not sent</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setViewingCommunication(comm)}
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {/* Pagination */}
              <TablePagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={sortedCommunications.length}
                itemsPerPage={itemsPerPage}
                onPageChange={setCurrentPage}
                className="mt-4 flex items-center justify-between"
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* View Communication Detail Modal */}
      {viewingCommunication && (
        <Card className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card className="relative z-50 w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Communication Details</CardTitle>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setViewingCommunication(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Client</p>
                  <p className="text-base font-medium">{viewingCommunication.client_name}</p>
                </div>
                {viewingCommunication.loan_number && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Loan Number</p>
                    <p className="text-base">{viewingCommunication.loan_number}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Type</p>
                  <p className="text-base">{getCommunicationTypeLabel(viewingCommunication.communication_type)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Direction</p>
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                      getDirectionBadgeColor(viewingCommunication.direction)
                    )}
                  >
                    {viewingCommunication.direction === 'inbound' ? 'Inbound' : 'Outbound'}
                  </span>
                </div>
                {viewingCommunication.subject && (
                  <div className="col-span-2">
                    <p className="text-sm font-medium text-muted-foreground">Subject</p>
                    <p className="text-base">{viewingCommunication.subject}</p>
                  </div>
                )}
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Created At</p>
                  <p className="text-base">{formatDate(viewingCommunication.created_at)}</p>
                </div>
                {viewingCommunication.sent_at && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Sent At</p>
                    <p className="text-base">{formatDate(viewingCommunication.sent_at)}</p>
                  </div>
                )}
                {viewingCommunication.direction === 'outbound' && !viewingCommunication.sent_at && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Status</p>
                    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
                      Pending
                    </span>
                  </div>
                )}
                {viewingCommunication.created_by_user_name && (
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Created By</p>
                    <p className="text-base">{viewingCommunication.created_by_user_name}</p>
                  </div>
                )}
              </div>
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-2">Message</p>
                <div className="bg-muted p-3 rounded-md">
                  <p className="text-base whitespace-pre-wrap">{viewingCommunication.message}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </Card>
      )}

      {/* Send Communication Modal */}
      <SendCommunicationModal
        isOpen={isSendModalOpen}
        onClose={() => setIsSendModalOpen(false)}
        onSuccess={() => {
          loadData();
        }}
      />
    </div>
  );
}
