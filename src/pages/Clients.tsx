import { useState, useMemo, useEffect } from 'react';
import {
  Card,
  CardContent,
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
  Plus,
  Edit,
  Trash2,
  Search,
  ChevronDown,
  Users,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  fetchClients,
  createClient,
  updateClient,
  deleteClient,
  type Client,
  type CreateClientData,
  type UpdateClientData,
} from '@/lib/clients';
import { uploadClientIdDocument } from '@/lib/documents';
import { ClientFormModal } from '@/components/ClientFormModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { TablePagination } from '@/components/ui/TablePagination';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    active: 'Active',
    inactive: 'Inactive',
    blacklisted: 'Blacklisted',
  };
  return labels[status] || status;
}

function getStatusBadgeClass(status: string): string {
  const classes: Record<string, string> = {
    active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    inactive: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
    blacklisted: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  };
  return classes[status] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200';
}

export default function Clients() {
  const { userProfile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isBulkActionLoading, setIsBulkActionLoading] = useState(false);
  const requestedEditId = searchParams.get('edit');

  // Check if user can create/edit clients
  const canEdit = useMemo(() => {
    return (
      userProfile?.role === 'super_admin' ||
      userProfile?.role === 'admin' ||
      userProfile?.role === 'credit_officer' ||
      userProfile?.role === 'head_of_credit'
    );
  }, [userProfile?.role]);

  // Check if user can edit a specific client
  // Admins and heads of credit can edit all clients; credit officers can only edit clients they created
  const canEditClient = (client: Client): boolean => {
    if (
      userProfile?.role === 'super_admin' ||
      userProfile?.role === 'admin' ||
      userProfile?.role === 'head_of_credit'
    ) {
      return true;
    }
    if (userProfile?.role === 'credit_officer') {
      return client.created_by_user_id === userProfile.id;
    }
    return false;
  };

  const clearEditQuery = () => {
    if (!searchParams.get('edit')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('edit');
    setSearchParams(next, { replace: true });
  };

  // Fetch clients
  useEffect(() => {
    loadClients();
  }, []);

  // Open edit modal when arriving with ?edit=<clientId>
  useEffect(() => {
    if (!requestedEditId || !canEdit || clients.length === 0) return;

    const clientToEdit = clients.find((client) => client.id === requestedEditId);
    if (!clientToEdit) {
      toast.error('Client not found');
      clearEditQuery();
      return;
    }

    if (!canEditClient(clientToEdit)) {
      toast.error('You do not have permission to edit this client');
      clearEditQuery();
      return;
    }

    setEditingClient(clientToEdit);
    setIsModalOpen(true);
  }, [requestedEditId, canEdit, clients, userProfile?.role, userProfile?.id]);

  const loadClients = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await fetchClients();
    if (fetchError) {
      setError(fetchError.message || 'Failed to fetch clients');
      setClients([]);
    } else {
      setClients(data || []);
    }
    setLoading(false);
  };

  // Filter clients
  const filteredClients = useMemo(() => {
    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      return clients.filter(
        (client) =>
          `${client.first_name} ${client.last_name}`.toLowerCase().includes(query) ||
          client.email.toLowerCase().includes(query) ||
          client.main_phone.toLowerCase().includes(query) ||
          (client.home_phone && client.home_phone.toLowerCase().includes(query)) ||
          (client.employment_company && client.employment_company.toLowerCase().includes(query))
      );
    }

    return clients;
  }, [clients, searchQuery]);

  // Use filtered clients directly (no sorting for now)
  const sortedClients = filteredClients;

  // Paginate clients
  const paginatedClients = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedClients.slice(startIndex, endIndex);
  }, [sortedClients, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedClients.length / itemsPerPage);
  const editableFilteredClients = sortedClients.filter((client) => canEditClient(client));
  const editablePaginatedClients = paginatedClients.filter((client) => canEditClient(client));
  const canBulkDelete = userProfile?.role === 'super_admin' || userProfile?.role === 'admin';

  // Handle create
  const handleCreate = () => {
    clearEditQuery();
    setEditingClient(null);
    setIsModalOpen(true);
  };

  // Handle edit
  const handleEdit = (client: Client) => {
    setEditingClient(client);
    setIsModalOpen(true);
  };

  // Handle delete
  const handleDelete = (id: string) => {
    setDeletingClientId(id);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingClientId) return;
    const { error } = await deleteClient(deletingClientId);
    if (error) {
      toast.error(`Failed to delete client: ${error.message || 'Unknown error'}`);
    } else {
      await loadClients();
      toast.success('Client deleted successfully');
      setIsDeleteModalOpen(false);
      setDeletingClientId(null);
    }
  };

  const toggleClientSelection = (clientId: string, checked: boolean) => {
    setSelectedClientIds((prev) =>
      checked ? Array.from(new Set([...prev, clientId])) : prev.filter((id) => id !== clientId)
    );
  };

  const handleToggleSelectAllPage = (checked: boolean) => {
    const pageIds = editablePaginatedClients.map((client) => client.id);
    if (checked) {
      setSelectedClientIds((prev) => Array.from(new Set([...prev, ...pageIds])));
      return;
    }
    setSelectedClientIds((prev) => prev.filter((id) => !pageIds.includes(id)));
  };

  const handleSelectAllFiltered = () => {
    setSelectedClientIds(editableFilteredClients.map((client) => client.id));
  };

  const handleClearSelection = () => {
    setSelectedClientIds([]);
  };

  const handleBulkStatusUpdate = async (status: 'active' | 'inactive' | 'blacklisted') => {
    if (selectedClientIds.length === 0) return;
    setIsBulkActionLoading(true);
    try {
      const results = await Promise.allSettled(
        selectedClientIds.map((clientId) =>
          updateClient(clientId, { status } as UpdateClientData)
        )
      );

      const successful = results.filter(
        (r) => r.status === 'fulfilled' && !r.value?.error
      ).length;
      const failed = results.length - successful;

      if (successful > 0) {
        toast.success(`Updated status for ${successful} client${successful === 1 ? '' : 's'}`);
      }
      if (failed > 0) {
        toast.error(`${failed} update${failed === 1 ? '' : 's'} failed`);
      }
      await loadClients();
      setSelectedClientIds([]);
    } catch (err: any) {
      toast.error(err.message || 'Bulk status update failed');
    } finally {
      setIsBulkActionLoading(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedClientIds.length === 0) return;
    setIsBulkActionLoading(true);
    try {
      const results = await Promise.allSettled(
        selectedClientIds.map((clientId) => deleteClient(clientId))
      );

      const successful = results.filter(
        (r) => r.status === 'fulfilled' && !r.value?.error
      ).length;
      const failed = results.length - successful;

      if (successful > 0) {
        toast.success(`Deleted ${successful} client${successful === 1 ? '' : 's'}`);
      }
      if (failed > 0) {
        toast.error(`${failed} deletion${failed === 1 ? '' : 's'} failed`);
      }

      await loadClients();
      setSelectedClientIds([]);
      setIsBulkDeleteModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || 'Bulk delete failed');
    } finally {
      setIsBulkActionLoading(false);
    }
  };

  // Handle form submit
  const handleFormSubmit = async (
    data: CreateClientData | UpdateClientData,
    options?: { idAttachmentFile?: File | null }
  ) => {
    setIsSubmitting(true);
    try {
      if (editingClient) {
        const { error } = await updateClient(editingClient.id, data as UpdateClientData);
        if (error) {
          throw new Error(error.message || 'Failed to update client');
        }
        if (options?.idAttachmentFile) {
          const { error: uploadError } = await uploadClientIdDocument(
            editingClient.id,
            options.idAttachmentFile,
            (data as UpdateClientData).id_type || editingClient.id_type || null
          );
          if (uploadError) {
            throw new Error(uploadError.message || 'Failed to upload ID attachment');
          }
        }
        toast.success('Client updated successfully');
      } else {
        const { data: createdClient, error } = await createClient(data as CreateClientData);
        if (error || !createdClient) {
          throw new Error(error.message || 'Failed to create client');
        }
        if (options?.idAttachmentFile) {
          const { error: uploadError } = await uploadClientIdDocument(
            createdClient.id,
            options.idAttachmentFile,
            (data as CreateClientData).id_type || null
          );
          if (uploadError) {
            throw new Error(uploadError.message || 'Failed to upload ID attachment');
          }
        }
        toast.success('Client created successfully');
      }
      await loadClients();
      setIsModalOpen(false);
      setEditingClient(null);
      clearEditQuery();
    } catch (err: any) {
      toast.error(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  useEffect(() => {
    const allowedIds = new Set(editableFilteredClients.map((client) => client.id));
    setSelectedClientIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }, [sortedClients, userProfile?.role, userProfile?.id]);

  const allPageSelected =
    editablePaginatedClients.length > 0 &&
    editablePaginatedClients.every((client) => selectedClientIds.includes(client.id));
  const somePageSelected =
    editablePaginatedClients.some((client) => selectedClientIds.includes(client.id)) &&
    !allPageSelected;

  if (loading) {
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
            Clients
          </h1>
          <p className="text-sm md:text-base text-muted-foreground mt-1">
            Manage client information and records
          </p>
        </div>
        {canEdit && (
          <Button onClick={handleCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Add Client
          </Button>
        )}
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
          placeholder="Search clients by name, email, phone, or company..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10"
        />
      </div>

      {canEdit && (
        <Card>
          <CardContent className="pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-3 py-1.5">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">{selectedClientIds.length}</span>
                <span className="text-sm text-muted-foreground">selected</span>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="min-w-[190px] justify-between"
                    disabled={isBulkActionLoading || editableFilteredClients.length === 0}
                  >
                    Bulk Actions
                    <ChevronDown className="h-4 w-4 opacity-70" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-1">
                  <div className="px-2 py-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                    Selection
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => handleToggleSelectAllPage(true)}
                    disabled={editablePaginatedClients.length === 0 || isBulkActionLoading}
                  >
                    Select Current Page
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={handleSelectAllFiltered}
                    disabled={editableFilteredClients.length === 0 || isBulkActionLoading}
                  >
                    Select All Filtered
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={handleClearSelection}
                    disabled={selectedClientIds.length === 0 || isBulkActionLoading}
                  >
                    Clear Selection
                  </Button>
                  <div className="my-1 h-px bg-border" />
                  <div className="px-2 py-1.5 text-xs uppercase tracking-wide text-muted-foreground">
                    Status
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => handleBulkStatusUpdate('active')}
                    disabled={selectedClientIds.length === 0 || isBulkActionLoading}
                  >
                    Mark Active
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => handleBulkStatusUpdate('inactive')}
                    disabled={selectedClientIds.length === 0 || isBulkActionLoading}
                  >
                    Mark Inactive
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => handleBulkStatusUpdate('blacklisted')}
                    disabled={selectedClientIds.length === 0 || isBulkActionLoading}
                  >
                    Mark Blacklisted
                  </Button>
                  {canBulkDelete && (
                    <>
                      <div className="my-1 h-px bg-border" />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start text-destructive hover:text-destructive"
                        onClick={() => setIsBulkDeleteModalOpen(true)}
                        disabled={selectedClientIds.length === 0 || isBulkActionLoading}
                      >
                        Delete Selected
                      </Button>
                    </>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  {canEdit && (
                    <TableHead className="w-12">
                      <Checkbox
                        checked={allPageSelected ? true : somePageSelected ? 'indeterminate' : false}
                        onCheckedChange={(checked) => handleToggleSelectAllPage(checked === true)}
                        aria-label="Select all on page"
                      />
                    </TableHead>
                  )}
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedClients.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={canEdit ? 7 : 5}
                      className="text-center py-8 text-muted-foreground"
                    >
                      No clients found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedClients.map((client) => (
                    <TableRow 
                      key={client.id}
                      className="cursor-pointer hover:bg-muted/50 transition-colors"
                      onClick={() => navigate(`/clients/${client.id}`)}
                    >
                      {canEdit && (
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selectedClientIds.includes(client.id)}
                            onCheckedChange={(checked) =>
                              toggleClientSelection(client.id, checked === true)
                            }
                            disabled={!canEditClient(client)}
                            aria-label={`Select ${client.first_name} ${client.last_name}`}
                          />
                        </TableCell>
                      )}
                      <TableCell className="font-medium">
                        {client.first_name} {client.last_name}
                      </TableCell>
                      <TableCell>{client.email}</TableCell>
                      <TableCell>{client.main_phone}</TableCell>
                      <TableCell>{client.employment_company || '-'}</TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(client.status)}`}>
                          {getStatusLabel(client.status)}
                        </span>
                      </TableCell>
                      {canEdit && (
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-2">
                            {canEditClient(client) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEdit(client);
                                }}
                                title="Edit"
                                className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                            )}
                            {(userProfile?.role === 'super_admin' || userProfile?.role === 'admin') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(client.id);
                                }}
                                title="Delete"
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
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
            totalItems={sortedClients.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="p-4 border-t"
          />
        </CardContent>
      </Card>

      {/* Client Form Modal */}
      {canEdit && (
        <ClientFormModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingClient(null);
            clearEditQuery();
          }}
          onSubmit={handleFormSubmit}
          client={editingClient}
          isLoading={isSubmitting}
        />
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingClientId(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Client"
        message="Are you sure you want to delete this client? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />

      <ConfirmModal
        isOpen={isBulkDeleteModalOpen}
        onClose={() => setIsBulkDeleteModalOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title="Delete Selected Clients"
        message={`Are you sure you want to delete ${selectedClientIds.length} selected client(s)? This action cannot be undone.`}
        confirmText={isBulkActionLoading ? 'Deleting...' : 'Delete Selected'}
        cancelText="Cancel"
        variant="danger"
      />
    </div>
  );
}
