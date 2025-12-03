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
import {
  fetchLoanProducts,
  createLoanProduct,
  updateLoanProduct,
  deleteLoanProduct,
  type LoanProduct,
  type CreateLoanProductData,
  type UpdateLoanProductData,
} from '@/lib/loanProducts';
import { ProductFormModal } from '@/components/ProductFormModal';
import { useAuth } from '@/contexts/AuthContext';

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

function getStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    active: 'Active',
    inactive: 'Inactive',
  };
  return labels[status] || status;
}

function getStatusBadgeClass(status: string): string {
  const classes: Record<string, string> = {
    active: 'bg-green-100 text-green-800',
    inactive: 'bg-gray-100 text-gray-800',
  };
  return classes[status] || 'bg-gray-100 text-gray-800';
}

function getTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    civil: 'Civil',
    business: 'Business',
    contract: 'Contract',
    private_employee: 'Private Employee',
    group: 'Group',
  };
  return labels[type] || type;
}

function getInterestMethodLabel(method: string): string {
  const labels: Record<string, string> = {
    simple_compound: 'Simple Compound',
    true_compound: 'True Compound',
    reducing_balance: 'Reducing Balance',
  };
  return labels[method] || method;
}

export default function Products() {
  const { userProfile } = useAuth();
  const [products, setProducts] = useState<LoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter state
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<LoanProduct | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Check if user can create/edit products (admin only)
  const canEdit = useMemo(() => {
    return userProfile?.role === 'admin';
  }, [userProfile?.role]);

  // Fetch products
  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await fetchLoanProducts();
    if (fetchError) {
      setError(fetchError.message || 'Failed to fetch products');
      setProducts([]);
    } else {
      setProducts(data || []);
    }
    setLoading(false);
  };

  // Filter products
  const filteredProducts = useMemo(() => {
    // Search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      return products.filter(
        (product) =>
          product.name.toLowerCase().includes(query) ||
          product.code.toLowerCase().includes(query) ||
          product.type.toLowerCase().includes(query)
      );
    }

    return products;
  }, [products, searchQuery]);

  // Use filtered products directly (no sorting for now)
  const sortedProducts = filteredProducts;

  // Paginate products
  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedProducts.slice(startIndex, endIndex);
  }, [sortedProducts, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(sortedProducts.length / itemsPerPage);

  // Handle create
  const handleCreate = () => {
    setEditingProduct(null);
    setIsModalOpen(true);
  };

  // Handle edit
  const handleEdit = (product: LoanProduct) => {
    setEditingProduct(product);
    setIsModalOpen(true);
  };

  // Handle delete
  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this product?')) {
      return;
    }

    const { error } = await deleteLoanProduct(id);
    if (error) {
      alert(`Failed to delete product: ${error.message || 'Unknown error'}`);
    } else {
      await loadProducts();
      alert('Product deleted successfully');
    }
  };

  // Handle form submit
  const handleFormSubmit = async (
    data: CreateLoanProductData | UpdateLoanProductData
  ) => {
    setIsSubmitting(true);
    try {
      if (editingProduct) {
        const { error } = await updateLoanProduct(editingProduct.id, data as UpdateLoanProductData);
        if (error) {
          throw new Error(error.message || 'Failed to update product');
        }
        alert('Product updated successfully');
      } else {
        const { error } = await createLoanProduct(data as CreateLoanProductData);
        if (error) {
          throw new Error(error.message || 'Failed to create product');
        }
        alert('Product created successfully');
      }
      await loadProducts();
      setIsModalOpen(false);
      setEditingProduct(null);
    } catch (err: any) {
      alert(err.message || 'An error occurred');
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
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Loading products...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            Loan Products
          </h1>
          <p className="text-sm md:text-base text-muted-foreground mt-1">
            Manage loan product configurations
          </p>
        </div>
        {canEdit && (
          <Button onClick={handleCreate}>
            <Plus className="h-4 w-4 mr-2" />
            Add Product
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
          placeholder="Search products by name, code, or type..."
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
                  <TableHead>Code</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Interest Rate</TableHead>
                  <TableHead>Amount Range</TableHead>
                  <TableHead>Term Range</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedProducts.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={canEdit ? 8 : 7}
                      className="text-center py-8 text-muted-foreground"
                    >
                      No products found
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedProducts.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell className="font-medium">
                        {product.name}
                      </TableCell>
                      <TableCell>{product.code}</TableCell>
                      <TableCell>{getTypeLabel(product.type)}</TableCell>
                      <TableCell>
                        {product.interest_rate.toFixed(2)}%
                      </TableCell>
                      <TableCell>
                        {formatNumber(product.min_amount)} - {formatNumber(product.max_amount)}
                      </TableCell>
                      <TableCell>
                        {product.min_term} - {product.max_term} months
                      </TableCell>
                      <TableCell>
                        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(product.status)}`}>
                          {getStatusLabel(product.status)}
                        </span>
                      </TableCell>
                      {canEdit && (
                        <TableCell>
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEdit(product)}
                              title="Edit"
                              className="text-green-600 hover:text-green-700 hover:bg-green-50"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(product.id)}
                              title="Delete"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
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

      {/* Product Form Modal */}
      {canEdit && (
        <ProductFormModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setEditingProduct(null);
          }}
          onSubmit={handleFormSubmit}
          product={editingProduct}
          isLoading={isSubmitting}
        />
      )}
    </div>
  );
}

