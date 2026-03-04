import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Plus,
  Edit,
  Trash2,
  Search,
  Briefcase,
  UserCircle2,
  Sparkles,
} from 'lucide-react';
import {
  createRole,
  deleteRole,
  fetchRoles,
  updateRole,
  type CreateRoleData,
  type Role,
  type UpdateRoleData,
} from '@/lib/roles';
import { RoleFormModal } from '@/components/RoleFormModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { PageLoader } from '@/components/ui/PageLoader';
import { TablePagination } from '@/components/ui/TablePagination';
import { toast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';

function formatRoleType(role: Role['app_role']) {
  if (role === 'admin') return 'Admin';
  return 'Credit Officer';
}

function formatSpecialization(role: Role) {
  const loanTypes = role.loan_types && role.loan_types.length > 0
    ? role.loan_types
    : (role.loan_type ? [role.loan_type] : []);
  if (loanTypes.length === 0) return 'None';
  return loanTypes
    .map((loanType) => {
      if (loanType === 'contract') return 'Private';
      if (loanType === 'private_employee') return 'Private Employee';
      return loanType.charAt(0).toUpperCase() + loanType.slice(1);
    })
    .join(', ');
}

function getRoleVisuals(role: Role) {
  if (role.app_role === 'admin') {
    return {
      border: 'border-blue-200 dark:border-blue-900',
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
      iconBg: 'bg-blue-100 dark:bg-blue-900/60',
      iconColor: 'text-blue-700 dark:text-blue-300',
      Icon: Briefcase,
    };
  }
  return {
    border: 'border-amber-200 dark:border-amber-900',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    iconBg: 'bg-amber-100 dark:bg-amber-900/60',
    iconColor: 'text-amber-700 dark:text-amber-300',
    Icon: UserCircle2,
  };
}

export default function Roles() {
  const { userProfile } = useAuth();
  const isSuperAdmin = userProfile?.role === 'super_admin';
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingRole, setDeletingRole] = useState<Role | null>(null);
  const itemsPerPage = 10;

  const loadRoles = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await fetchRoles();
    if (fetchError) {
      setError((fetchError as { message?: string })?.message || 'Failed to load roles');
      setRoles([]);
    } else {
      setRoles(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadRoles();
  }, []);

  const filteredRoles = useMemo(() => {
    if (!searchQuery.trim()) return roles;
    const query = searchQuery.toLowerCase();
    return roles.filter(
      (role) =>
        role.name.toLowerCase().includes(query) ||
        role.code.toLowerCase().includes(query) ||
        role.app_role.toLowerCase().includes(query)
    );
  }, [roles, searchQuery]);
  const visibleRoles = useMemo(() => {
    if (isSuperAdmin) return filteredRoles;
    return filteredRoles.filter((role) => role.app_role !== 'super_admin');
  }, [filteredRoles, isSuperAdmin]);

  const totalPages = Math.ceil(visibleRoles.length / itemsPerPage);
  const paginatedRoles = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return visibleRoles.slice(start, start + itemsPerPage);
  }, [visibleRoles, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const handleCreate = () => {
    setEditingRole(null);
    setIsFormOpen(true);
  };

  const handleEdit = (role: Role) => {
    setEditingRole(role);
    setIsFormOpen(true);
  };

  const handleDelete = (role: Role) => {
    setDeletingRole(role);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingRole) return;
    const { error } = await deleteRole(deletingRole.id);
    if (error) {
      toast.error((error as { message?: string })?.message || 'Failed to delete role');
      return;
    }
    toast.success('Role deleted');
    setIsDeleteModalOpen(false);
    setDeletingRole(null);
    await loadRoles();
  };

  const handleSubmit = async (data: CreateRoleData | UpdateRoleData) => {
    setIsSubmitting(true);
    try {
      if (editingRole) {
        const { error } = await updateRole(editingRole.id, data as UpdateRoleData);
        if (error) throw error;
        toast.success('Role updated');
      } else {
        const { error } = await createRole(data as CreateRoleData);
        if (error) throw error;
        toast.success('Role created');
      }
      await loadRoles();
      setIsFormOpen(false);
      setEditingRole(null);
    } catch (err: unknown) {
      toast.error((err as { message?: string })?.message || 'Failed to save role');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <PageLoader />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden border-slate-200 dark:border-slate-700">
        <CardContent className="p-0">
          <div className="relative">
            <div className="absolute inset-0 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900" />
            <div className="absolute right-0 top-0 h-full w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(59,130,246,0.28),transparent_55%)]" />
            <div className="relative p-6 md:p-7 text-white">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium">
                    <Sparkles className="h-3.5 w-3.5" />
                    Access Control
                  </div>
                  <h1 className="mt-3 text-2xl md:text-3xl font-semibold tracking-tight">Roles Management</h1>
                  <p className="mt-2 text-sm text-slate-200 max-w-xl">
                    Configure role hierarchy, specialization, and lifecycle for all user access profiles.
                  </p>
                </div>
                <Button
                  onClick={handleCreate}
                  className="bg-white text-slate-900 hover:bg-slate-100 shadow-sm dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Role
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, code, or role type..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 h-11 border-slate-200 focus-visible:ring-slate-400 dark:border-slate-700 dark:focus-visible:ring-slate-500"
        />
      </div>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      {paginatedRoles.length === 0 ? (
        <Card className="border-dashed border-slate-300 dark:border-slate-700">
          <CardContent className="py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
              <Search className="h-5 w-5 text-slate-500 dark:text-slate-300" />
            </div>
            <p className="font-medium">No roles found</p>
            <p className="text-sm text-muted-foreground mt-1">
              Try a different search term or create a new role.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {paginatedRoles.map((role) => {
            const visuals = getRoleVisuals(role);
            const RoleIcon = visuals.Icon;
            return (
              <Card key={role.id} className={cn('overflow-hidden transition-shadow hover:shadow-md', visuals.border)}>
                <CardContent className="p-0">
                  <div className="border-b bg-slate-50/70 dark:bg-slate-900/40 px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={cn('mt-0.5 rounded-lg p-2', visuals.iconBg)}>
                          <RoleIcon className={cn('h-4 w-4', visuals.iconColor)} />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-base truncate">{role.name}</h3>
                          <p className="font-mono text-xs text-muted-foreground mt-1">{role.code}</p>
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          role.status === 'active'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                        )}
                      >
                        {role.status}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Role Class</span>
                      <Badge variant="outline" className={visuals.chip}>
                        {formatRoleType(role.app_role)}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Specialization</span>
                      <span className="font-medium">{formatSpecialization(role)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">System Managed</span>
                      <span className="font-medium">{role.is_system ? 'Yes' : 'No'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 border-t bg-slate-50/60 dark:bg-slate-900/30 px-4 py-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleEdit(role)}
                      title="Edit"
                      className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(role)}
                      title={role.is_system ? 'System roles cannot be deleted' : 'Delete'}
                      disabled={role.is_system}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50 disabled:text-slate-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={visibleRoles.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="p-4"
          />
        </CardContent>
      </Card>

      <RoleFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingRole(null);
        }}
        onSubmit={handleSubmit}
        role={editingRole}
        isLoading={isSubmitting}
      />

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingRole(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Role"
        message="Are you sure you want to delete this role? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />
    </div>
  );
}
