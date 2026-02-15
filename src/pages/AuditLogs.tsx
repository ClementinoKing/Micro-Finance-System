import { useState, useEffect, useCallback } from 'react';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Search } from 'lucide-react';
import {
  fetchAuditLogs,
  formatAuditDate,
  getActionLabel,
  type AuditLog,
  type AuditLogFilters,
} from '@/lib/auditLogs';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';

export default function AuditLogs() {
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 25;

  const loadAuditLogs = useCallback(async () => {
    setLoading(true);
    setError(null);

    const filters: AuditLogFilters = {};
    
    // If search query exists, search in action and entity_type
    if (searchQuery.trim()) {
      // For simplicity, we'll filter by action
      // In a real app, you might want to search across multiple fields
      filters.action = searchQuery.trim();
    }

    const offset = (currentPage - 1) * itemsPerPage;
    const { data, error: fetchError, count } = await fetchAuditLogs(
      filters,
      itemsPerPage,
      offset
    );

    if (fetchError) {
      setError(fetchError.message || 'Failed to fetch audit logs');
      setAuditLogs([]);
    } else {
      setAuditLogs(data || []);
      setTotalCount(count || 0);
    }
    setLoading(false);
  }, [currentPage, searchQuery]);

  // Fetch audit logs
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadAuditLogs();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [loadAuditLogs]);

  const totalPages = Math.ceil(totalCount / itemsPerPage);

  if (loading && auditLogs.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            Audit Log
          </h1>
          <p className="text-sm md:text-base text-muted-foreground mt-1">
            View system activity and changes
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

      {/* Search Bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by action..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setCurrentPage(1);
          }}
          className="pl-10"
        />
      </div>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date & Time</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity Type</TableHead>
                  <TableHead>Entity ID</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLogs.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center py-8 text-muted-foreground"
                    >
                      No audit logs found
                    </TableCell>
                  </TableRow>
                ) : (
                  auditLogs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="font-medium">
                        {formatAuditDate(log.created_at)}
                      </TableCell>
                      <TableCell>
                        {log.user_id ? (
                          <span className="text-sm font-mono text-muted-foreground">
                            {log.user_id.substring(0, 8)}...
                          </span>
                        ) : (
                          <span className="text-muted-foreground">System</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                          {getActionLabel(log.action)}
                        </span>
                      </TableCell>
                      <TableCell>
                        {log.entity_type || '-'}
                      </TableCell>
                      <TableCell>
                        {log.entity_id ? (
                          <span className="text-sm font-mono">
                            {log.entity_id.substring(0, 8)}...
                          </span>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalCount}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="p-4 border-t"
          />
        </CardContent>
      </Card>
    </div>
  );
}
