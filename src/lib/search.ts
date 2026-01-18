import { supabase } from './supabase';

export type SearchResultType = 'client' | 'loan' | 'application' | 'user' | 'product' | 'repayment' | 'document' | 'communication' | 'audit_log';

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle: string;
  metadata?: string;
  url: string;
}

const RESULTS_PER_TYPE = 5;

/**
 * Search clients by name, email, phone, or ID number
 */
async function searchClients(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('clients')
      .select('id, first_name, last_name, email, main_phone, id_number, status')
      .is('deleted_at', null)
      .or(`first_name.ilike.${searchPattern},last_name.ilike.${searchPattern},email.ilike.${searchPattern},main_phone.ilike.${searchPattern},id_number.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((client) => ({
      id: client.id,
      type: 'client' as const,
      title: `${client.first_name} ${client.last_name}`,
      subtitle: client.email || client.main_phone || '',
      metadata: client.status,
      url: `/clients`,
    }));
  } catch (error) {
    return [];
  }
}

/**
 * Search loans by loan number or client name
 */
async function searchLoans(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('loans')
      .select(`
        id,
        loan_number,
        status,
        client:clients!loans_client_id_fkey(id, first_name, last_name)
      `)
      .is('deleted_at', null)
      .ilike('loan_number', searchPattern)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((loan: any) => {
      const client = loan.client;
      const clientName = client ? `${client.first_name} ${client.last_name}` : 'Unknown Client';
      
      return {
        id: loan.id,
        type: 'loan' as const,
        title: loan.loan_number,
        subtitle: clientName,
        metadata: loan.status,
        url: `/loans/${loan.id}`,
      };
    });
  } catch (error) {
    // Fallback: search by loan number only if join fails
    try {
      const { data, error } = await supabase
        .from('loans')
        .select('id, loan_number, status')
        .is('deleted_at', null)
        .ilike('loan_number', searchPattern)
        .limit(RESULTS_PER_TYPE);

      if (error || !data) return [];

      return data.map((loan) => ({
        id: loan.id,
        type: 'loan' as const,
        title: loan.loan_number,
        subtitle: 'Loan',
        metadata: loan.status,
        url: `/loans/${loan.id}`,
      }));
    } catch (fallbackError) {
      return [];
    }
  }
}

/**
 * Search loan applications by application number or client name
 */
async function searchApplications(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('loan_applications')
      .select(`
        id,
        application_number,
        status,
        client:clients!loan_applications_client_id_fkey(id, first_name, last_name)
      `)
      .is('deleted_at', null)
      .ilike('application_number', searchPattern)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((app: any) => {
      const client = app.client;
      const clientName = client ? `${client.first_name} ${client.last_name}` : 'Unknown Client';
      
      return {
        id: app.id,
        type: 'application' as const,
        title: app.application_number,
        subtitle: clientName,
        metadata: app.status,
        url: `/applications/${app.id}`,
      };
    });
  } catch (error) {
    // Fallback: search by application number only if join fails
    try {
      const { data, error } = await supabase
        .from('loan_applications')
        .select('id, application_number, status')
        .is('deleted_at', null)
        .ilike('application_number', searchPattern)
        .limit(RESULTS_PER_TYPE);

      if (error || !data) return [];

      return data.map((app) => ({
        id: app.id,
        type: 'application' as const,
        title: app.application_number,
        subtitle: 'Application',
        metadata: app.status,
        url: `/applications/${app.id}`,
      }));
    } catch (fallbackError) {
      return [];
    }
  }
}

/**
 * Search users by name or email
 */
async function searchUsers(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, email, role, status')
      .is('deleted_at', null)
      .or(`name.ilike.${searchPattern},email.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((user) => ({
      id: user.id,
      type: 'user' as const,
      title: user.name,
      subtitle: user.email,
      metadata: `${user.role} • ${user.status}`,
      url: `/admin`,
    }));
  } catch (error) {
    return [];
  }
}

/**
 * Search loan products by name or code
 */
async function searchProducts(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('loan_products')
      .select('id, name, code, status')
      .is('deleted_at', null)
      .or(`name.ilike.${searchPattern},code.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((product) => ({
      id: product.id,
      type: 'product' as const,
      title: product.name,
      subtitle: product.code,
      metadata: product.status,
      url: `/products`,
    }));
  } catch (error) {
    return [];
  }
}

/**
 * Search repayments by repayment number, reference number, or receipt number
 */
async function searchRepayments(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('repayments')
      .select(`
        id,
        repayment_number,
        reference_number,
        receipt_number,
        status,
        loan:loans!repayments_loan_id_fkey(loan_number, client:clients!loans_client_id_fkey(first_name, last_name))
      `)
      .is('deleted_at', null)
      .or(`repayment_number.ilike.${searchPattern},reference_number.ilike.${searchPattern},receipt_number.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((repayment: any) => {
      const loan = repayment.loan;
      const client = loan?.client;
      const clientName = client ? `${client.first_name} ${client.last_name}` : 'Unknown';
      const loanNumber = loan?.loan_number || 'N/A';
      
      return {
        id: repayment.id,
        type: 'repayment' as const,
        title: repayment.repayment_number || repayment.reference_number || repayment.receipt_number || 'Repayment',
        subtitle: `Loan: ${loanNumber} • Client: ${clientName}`,
        metadata: repayment.status,
        url: `/repayments`,
      };
    });
  } catch (error) {
    // Fallback: search without joins
    try {
      const { data, error } = await supabase
        .from('repayments')
        .select('id, repayment_number, reference_number, receipt_number, status')
        .is('deleted_at', null)
        .or(`repayment_number.ilike.${searchPattern},reference_number.ilike.${searchPattern},receipt_number.ilike.${searchPattern}`)
        .limit(RESULTS_PER_TYPE);

      if (error || !data) return [];

      return data.map((repayment) => ({
        id: repayment.id,
        type: 'repayment' as const,
        title: repayment.repayment_number || repayment.reference_number || repayment.receipt_number || 'Repayment',
        subtitle: 'Repayment',
        metadata: repayment.status,
        url: `/repayments`,
      }));
    } catch (fallbackError) {
      return [];
    }
  }
}

/**
 * Search documents by name or document type
 */
async function searchDocuments(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('documents')
      .select('id, name, document_type, entity_type, entity_id, file_name')
      .is('deleted_at', null)
      .or(`name.ilike.${searchPattern},document_type.ilike.${searchPattern},file_name.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((doc) => ({
      id: doc.id,
      type: 'document' as const,
      title: doc.name || doc.file_name || 'Document',
      subtitle: `${doc.document_type} • ${doc.entity_type}`,
      metadata: doc.file_name,
      url: `/documents`,
    }));
  } catch (error) {
    return [];
  }
}

/**
 * Search communications by subject or message
 */
async function searchCommunications(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('client_communications')
      .select(`
        id,
        subject,
        message,
        communication_type,
        client:clients!client_communications_client_id_fkey(id, first_name, last_name)
      `)
      .or(`subject.ilike.${searchPattern},message.ilike.${searchPattern}`)
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((comm: any) => {
      const client = comm.client;
      const clientName = client ? `${client.first_name} ${client.last_name}` : 'Unknown Client';
      const preview = comm.message?.substring(0, 50) || comm.subject || 'Communication';
      
      return {
        id: comm.id,
        type: 'communication' as const,
        title: comm.subject || preview,
        subtitle: `Client: ${clientName} • ${comm.communication_type}`,
        metadata: preview.length > 50 ? preview + '...' : preview,
        url: `/communications`,
      };
    });
  } catch (error) {
    // Fallback: search without joins
    try {
      const { data, error } = await supabase
        .from('client_communications')
        .select('id, subject, message, communication_type')
        .or(`subject.ilike.${searchPattern},message.ilike.${searchPattern}`)
        .limit(RESULTS_PER_TYPE);

      if (error || !data) return [];

      return data.map((comm) => ({
        id: comm.id,
        type: 'communication' as const,
        title: comm.subject || comm.message?.substring(0, 50) || 'Communication',
        subtitle: comm.communication_type,
        metadata: comm.message?.substring(0, 50),
        url: `/communications`,
      }));
    } catch (fallbackError) {
      return [];
    }
  }
}

/**
 * Search audit logs by action or entity type
 */
async function searchAuditLogs(query: string): Promise<SearchResult[]> {
  const searchPattern = `%${query}%`;
  
  try {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, action, entity_type, entity_id, created_at')
      .or(`action.ilike.${searchPattern},entity_type.ilike.${searchPattern}`)
      .order('created_at', { ascending: false })
      .limit(RESULTS_PER_TYPE);

    if (error || !data) return [];

    return data.map((log) => ({
      id: log.id,
      type: 'audit_log' as const,
      title: log.action,
      subtitle: log.entity_type ? `${log.entity_type} • ${log.entity_id || 'N/A'}` : 'System Action',
      metadata: new Date(log.created_at).toLocaleDateString(),
      url: `/audit-log`,
    }));
  } catch (error) {
    return [];
  }
}

export interface SearchResults {
  clients: SearchResult[];
  loans: SearchResult[];
  applications: SearchResult[];
  users: SearchResult[];
  products: SearchResult[];
  repayments: SearchResult[];
  documents: SearchResult[];
  communications: SearchResult[];
  audit_logs: SearchResult[];
  total: number;
}

/**
 * Search across all entities
 * @param query - Search query string
 * @returns Combined search results grouped by entity type
 */
export async function searchAll(query: string): Promise<SearchResults> {
  if (!query || query.trim().length < 2) {
    return {
      clients: [],
      loans: [],
      applications: [],
      users: [],
      products: [],
      repayments: [],
      documents: [],
      communications: [],
      audit_logs: [],
      total: 0,
    };
  }

  const trimmedQuery = query.trim();

  // Execute all searches in parallel
  const [
    clients,
    loans,
    applications,
    users,
    products,
    repayments,
    documents,
    communications,
    audit_logs,
  ] = await Promise.all([
    searchClients(trimmedQuery),
    searchLoans(trimmedQuery),
    searchApplications(trimmedQuery),
    searchUsers(trimmedQuery),
    searchProducts(trimmedQuery),
    searchRepayments(trimmedQuery),
    searchDocuments(trimmedQuery),
    searchCommunications(trimmedQuery),
    searchAuditLogs(trimmedQuery),
  ]);

  const total =
    clients.length +
    loans.length +
    applications.length +
    users.length +
    products.length +
    repayments.length +
    documents.length +
    communications.length +
    audit_logs.length;

  return {
    clients,
    loans,
    applications,
    users,
    products,
    repayments,
    documents,
    communications,
    audit_logs,
    total,
  };
}
