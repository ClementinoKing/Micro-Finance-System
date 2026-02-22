import { useState, useMemo, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Plus,
  Edit,
  Trash2,
  Search,
  Sparkles,
  ShieldCheck,
  Mail,
  UserCircle2,
} from 'lucide-react';
import {
  fetchUsers,
  createUser,
  updateUser,
  deleteUser,
  type User,
  type CreateUserData,
  type UpdateUserData,
} from '@/lib/users';
import { UserFormModal } from '@/components/UserFormModal';
import { ConfirmModal } from '@/components/ConfirmModal';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { TablePagination } from '@/components/ui/TablePagination';
import { upsertRolePermissions } from '@/lib/permissions';
import { cn } from '@/lib/utils';

function getRoleLabel(role: string): string {
  const labels: Record<string, string> = {
    super_admin: 'Super Admin',
    admin: 'Admin',
    credit_officer: 'Credit Officer',
    head_of_credit: 'Head of Credit',
  };
  return labels[role] || role;
}

function getSpecializationLabel(
  type: User['credit_officer_loan_type'],
  types?: Array<'civil' | 'business' | 'contract' | 'private_employee' | 'group'>
): string {
  const resolved = types && types.length > 0 ? types : (type ? [type] : []);
  if (resolved.length === 0) return 'None';
  return resolved
    .map((item) => {
      if (item === 'contract') return 'Private';
      if (item === 'private_employee') return 'Private Employee';
      return item.charAt(0).toUpperCase() + item.slice(1);
    })
    .join(', ');
}

function getRoleTheme(user: User) {
  const roleType = user.role_info?.app_role || user.role;

  if (roleType === 'super_admin') {
    return {
      border: 'border-emerald-200 dark:border-emerald-900',
      iconBg: 'bg-emerald-100 dark:bg-emerald-900/60',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
      chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
    };
  }

  if (roleType === 'admin') {
    return {
      border: 'border-blue-200 dark:border-blue-900',
      iconBg: 'bg-blue-100 dark:bg-blue-900/60',
      iconColor: 'text-blue-700 dark:text-blue-300',
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
    };
  }

  return {
    border: 'border-amber-200 dark:border-amber-900',
    iconBg: 'bg-amber-100 dark:bg-amber-900/60',
    iconColor: 'text-amber-700 dark:text-amber-300',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
  };
}

export default function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await fetchUsers();
    if (fetchError) {
      setError(fetchError.message || 'Failed to fetch users');
      setUsers([]);
    } else {
      setUsers(data || []);
    }
    setLoading(false);
  };

  const filteredUsers = useMemo(() => {
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      return users.filter((user) => user.name.toLowerCase().includes(query) || user.email.toLowerCase().includes(query));
    }

    return users;
  }, [users, searchQuery]);

  const sortedUsers = filteredUsers;

  const paginatedUsers = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedUsers.slice(startIndex, endIndex);
  }, [sortedUsers, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedUsers.length / itemsPerPage);

  const handleCreate = () => {
    setEditingUser(null);
    setIsModalOpen(true);
  };

  const handleEdit = (user: User) => {
    setEditingUser(user);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    setDeletingUserId(id);
    setIsDeleteModalOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!deletingUserId) return;
    const { error } = await deleteUser(deletingUserId);
    if (error) {
      toast.error(`Failed to delete user: ${error.message || 'Unknown error'}`);
    } else {
      await loadUsers();
      toast.success('User deleted successfully');
      setIsDeleteModalOpen(false);
      setDeletingUserId(null);
    }
  };

  const handleFormSubmit = async (data: CreateUserData | UpdateUserData) => {
    setIsSubmitting(true);
    try {
      if (editingUser) {
        const { error } = await updateUser(editingUser.id, data as UpdateUserData);
        if (error) {
          throw new Error(error.message || 'Failed to update user');
        }
        if ((data as UpdateUserData).role_id && (data as UpdateUserData).role_permission_ids) {
          const { error: permissionError } = await upsertRolePermissions(
            (data as UpdateUserData).role_id as string,
            (data as UpdateUserData).role_permission_ids || []
          );
          if (permissionError) {
            throw new Error((permissionError as { message?: string })?.message || 'Failed to map role permissions');
          }
        }
        toast.success('User updated successfully');
      } else {
        const { error } = await createUser(data as CreateUserData);
        if (error) {
          throw new Error(error.message || 'Failed to create user');
        }
        if ((data as CreateUserData).role_id && (data as CreateUserData).role_permission_ids) {
          const { error: permissionError } = await upsertRolePermissions(
            (data as CreateUserData).role_id,
            (data as CreateUserData).role_permission_ids || []
          );
          if (permissionError) {
            throw new Error((permissionError as { message?: string })?.message || 'Failed to map role permissions');
          }
        }
        toast.success('User created successfully');
      }
      await loadUsers();
      setIsModalOpen(false);
      setEditingUser(null);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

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
                    Access Directory
                  </div>
                  <h1 className="mt-3 text-2xl md:text-3xl font-semibold tracking-tight">Users & Roles</h1>
                  <p className="mt-2 text-sm text-slate-200 max-w-xl">
                    Manage user accounts, role assignment, status, and specialization from one workspace.
                  </p>
                </div>
                <Button onClick={handleCreate} className="bg-white text-slate-900 hover:bg-slate-100 shadow-sm dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
                  <Plus className="h-4 w-4 mr-2" />
                  Add User
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-destructive">
          <CardContent className="pt-6">
            <p className="text-destructive">{error}</p>
          </CardContent>
        </Card>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name or email..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 h-11 border-slate-200 focus-visible:ring-slate-400 dark:border-slate-700 dark:focus-visible:ring-slate-500"
        />
      </div>

      <Card>
        <CardContent className="p-4 md:p-5">
          {paginatedUsers.length === 0 ? (
            <Card className="border-dashed border-slate-300 dark:border-slate-700">
              <CardContent className="py-12 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                  <Search className="h-5 w-5 text-slate-500 dark:text-slate-300" />
                </div>
                <p className="font-medium">No users found</p>
                <p className="text-sm text-muted-foreground mt-1">Try another search term or add a new user.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {paginatedUsers.map((user) => {
                const theme = getRoleTheme(user);
                const roleLabel = user.role_info?.name || getRoleLabel(user.role);
                const roleType = user.role_info?.app_role || user.role;
                const specializationSource =
                  roleType === 'credit_officer'
                    ? (user.role_info?.loan_type || user.credit_officer_loan_type)
                    : null;
                const specialization = getSpecializationLabel(
                  specializationSource,
                  user.role_info?.loan_types
                );

                return (
                  <Card key={user.id} className={cn('overflow-hidden transition-shadow hover:shadow-md', theme.border)}>
                    <CardContent className="p-0">
                      <div className="border-b bg-slate-50/70 dark:bg-slate-900/40 px-4 py-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className={cn('rounded-lg p-2', theme.iconBg)}>
                              <UserCircle2 className={cn('h-4 w-4', theme.iconColor)} />
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-semibold text-sm truncate">{user.name}</h3>
                              <p className="mt-1 text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                                <Mail className="h-3 w-3 shrink-0" />
                                <span className="truncate">{user.email}</span>
                              </p>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              user.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900'
                                : user.status === 'suspended'
                                  ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900'
                                  : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                            )}
                          >
                            {user.status}
                          </Badge>
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="flex items-center justify-between text-sm gap-2">
                          <span className="text-muted-foreground">Role</span>
                          <Badge variant="outline" className={cn('max-w-[65%] truncate', theme.chip)}>
                            {roleLabel}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between text-sm gap-2">
                          <span className="text-muted-foreground">Specialization</span>
                          <span className="font-medium text-right truncate">{specialization}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm gap-2">
                          <span className="text-muted-foreground inline-flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            User ID
                          </span>
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-300 truncate max-w-[65%]">{user.id.slice(0, 8)}</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 border-t bg-slate-50/60 dark:bg-slate-900/30 px-3 py-2.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(user)}
                          title="Edit"
                          className="text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(user.id)}
                          title="Delete"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50"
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

          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={sortedUsers.length}
            itemsPerPage={itemsPerPage}
            onPageChange={setCurrentPage}
            className="p-4 border-t mt-4"
          />
        </CardContent>
      </Card>

      <UserFormModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingUser(null);
        }}
        onSubmit={handleFormSubmit}
        user={editingUser}
        isLoading={isSubmitting}
      />

      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingUserId(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete User"
        message="Are you sure you want to delete this user? This action cannot be undone."
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />
    </div>
  );
}
