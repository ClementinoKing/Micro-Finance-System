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
  ChevronLeft,
  ChevronRight,
  Search,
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
import { ClientFormModal } from '@/components/ClientFormModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { useAuth } from '@/contexts/AuthContext';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';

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
    active: 'bg-green-100 text-green-800',
    inactive: 'bg-gray-100 text-gray-800',
    blacklisted: 'bg-red-100 text-red-800',
  };
  return classes[status] || 'bg-gray-100 text-gray-800';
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
  const requestedEditId = searchParams.get('edit');

  // Check if user can create/edit clients (admin or credit_officer)
  const canEdit = useMemo(() => {
    return userProfile?.role === 'admin' || userProfile?.role === 'credit_officer';
  }, [userProfile?.role]);

  // Check if user can edit a specific client
  // Admins can edit all clients, credit officers can only edit clients they created
  const canEditClient = (client: Client): boolean => {
    if (userProfile?.role === 'admin') {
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

  // Handle form submit
  const handleFormSubmit = async (
    data: CreateClientData | UpdateClientData
  ) => {
    setIsSubmitting(true);
    try {
      if (editingClient) {
        const { error } = await updateClient(editingClient.id, data as UpdateClientData);
        if (error) {
          throw new Error(error.message || 'Failed to update client');
        }
        toast.success('Client updated successfully');
      } else {
        const { error } = await createClient(data as CreateClientData);
        if (error) {
          throw new Error(error.message || 'Failed to create client');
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

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="rounded-md border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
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
                      colSpan={canEdit ? 6 : 5}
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
                            {userProfile?.role === 'admin' && (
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
          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-4 p-4 border-t">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  disabled={currentPage === totalPages}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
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
    </div>
  );
}
