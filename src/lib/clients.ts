import { getCurrentUserNetworkAware, supabase } from './supabase';
import {
  getPortfolioScopeContext,
  isCreditOfficerPortfolioScoped,
  isClientVisibleForPortfolio,
} from './portfolioScope';

export interface Client {
  id: string;
  email: string;
  main_phone: string;
  address: string | null;
  date_of_birth: string | null;
  status: 'active' | 'inactive' | 'blacklisted';
  employment_company: string | null;
  employment_position: string | null;
  employment_employee_number: string | null;
  employment_start_date: string | null;
  gross_monthly_income: number | null;
  other_income: number | null;
  total_gross_income: number | null;
  net_take_home_pay: number | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  preferred_contact_method: 'email' | 'phone' | 'sms';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  created_by_user_id: string | null;
  first_name: string;
  last_name: string;
  id_type: 'national_id' | 'passport' | 'drivers_license' | null;
  id_number: string | null;
  marital_status: 'single' | 'married' | 'divorced' | 'widowed' | 'separated' | null;
  dependents: number;
  home_phone: string | null;
  nationality: string;
  latitude: number | null;
  longitude: number | null;
  title: 'Prof' | 'Dr' | 'Mr' | 'Mrs' | 'Ms' | null;
  gender: 'male' | 'female' | 'other' | null;
  bank_account_number: string | null;
  bank_name: string | null;
  bank_branch: string | null;
}

export interface CreateClientData {
  first_name: string;
  last_name: string;
  email: string;
  main_phone: string;
  address?: string | null;
  date_of_birth?: string | null;
  status: 'active' | 'inactive' | 'blacklisted';
  employment_company?: string | null;
  employment_position?: string | null;
  employment_employee_number?: string | null;
  employment_start_date?: string | null;
  gross_monthly_income?: number | null;
  other_income?: number | null;
  total_gross_income?: number | null;
  net_take_home_pay?: number | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  preferred_contact_method?: 'email' | 'phone' | 'sms';
  id_type?: 'national_id' | 'passport' | 'drivers_license' | null;
  id_number?: string | null;
  marital_status?: 'single' | 'married' | 'divorced' | 'widowed' | 'separated' | null;
  dependents?: number;
  home_phone?: string | null;
  nationality?: string;
  latitude?: number | null;
  longitude?: number | null;
  title?: 'Prof' | 'Dr' | 'Mr' | 'Mrs' | 'Ms' | null;
  gender?: 'male' | 'female' | 'other' | null;
  bank_account_number?: string | null;
  bank_name?: string | null;
  bank_branch?: string | null;
}

export interface UpdateClientData {
  first_name?: string;
  last_name?: string;
  email?: string;
  main_phone?: string;
  address?: string | null;
  date_of_birth?: string | null;
  status?: 'active' | 'inactive' | 'blacklisted';
  employment_company?: string | null;
  employment_position?: string | null;
  employment_employee_number?: string | null;
  employment_start_date?: string | null;
  gross_monthly_income?: number | null;
  other_income?: number | null;
  total_gross_income?: number | null;
  net_take_home_pay?: number | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  preferred_contact_method?: 'email' | 'phone' | 'sms';
  id_type?: 'national_id' | 'passport' | 'drivers_license' | null;
  id_number?: string | null;
  marital_status?: 'single' | 'married' | 'divorced' | 'widowed' | 'separated' | null;
  dependents?: number;
  home_phone?: string | null;
  nationality?: string;
  latitude?: number | null;
  longitude?: number | null;
  title?: 'Prof' | 'Dr' | 'Mr' | 'Mrs' | 'Ms' | null;
  gender?: 'male' | 'female' | 'other' | null;
  bank_account_number?: string | null;
  bank_name?: string | null;
  bank_branch?: string | null;
}

async function fetchMatchingClientIdsForLoanType(loanType: string): Promise<{
  data: Set<string> | null;
  error: any;
}> {
  try {
    const normalizeId = (value: string | null | undefined): string =>
      (value || '').replace(/\s+/g, '').toUpperCase();

    const [
      { data: applicationRows, error: applicationError },
      { data: loanRows, error: loanError },
      { data: groupMemberRows, error: groupMemberError },
      { data: clientRows, error: clientError },
    ] =
      await Promise.all([
        supabase
          .from('loan_applications')
          .select('client_id, product:loan_products(type)')
          .is('deleted_at', null),
        supabase
          .from('loans')
          .select('client_id, product:loan_products(type)')
          .is('deleted_at', null),
        supabase
          .from('group_members')
          .select('national_id, application:loan_applications(deleted_at, product:loan_products(type))'),
        supabase
          .from('clients')
          .select('id,id_number')
          .is('deleted_at', null),
      ]);

    if (applicationError || loanError || groupMemberError || clientError) {
      return { data: null, error: applicationError || loanError || groupMemberError || clientError };
    }

    const clientIdByNationalId = new Map<string, string>();
    for (const row of (clientRows || []) as any[]) {
      const normalized = normalizeId(row?.id_number);
      if (normalized && row?.id) {
        clientIdByNationalId.set(normalized, row.id);
      }
    }

    const getType = (productRelation: any): string | null => {
      if (!productRelation) return null;
      if (Array.isArray(productRelation)) return productRelation[0]?.type ?? null;
      return productRelation.type ?? null;
    };

    const matchingClientIds = new Set<string>();
    for (const row of (applicationRows || []) as any[]) {
      if (getType(row?.product) === loanType && row?.client_id) {
        matchingClientIds.add(row.client_id);
      }
    }
    for (const row of (loanRows || []) as any[]) {
      if (getType(row?.product) === loanType && row?.client_id) {
        matchingClientIds.add(row.client_id);
      }
    }
    for (const row of (groupMemberRows || []) as any[]) {
      const application = Array.isArray(row?.application) ? row.application[0] : row?.application;
      const applicationType = getType(application?.product);
      if (application?.deleted_at) continue;
      if (applicationType !== loanType) continue;

      const mappedClientId = clientIdByNationalId.get(normalizeId(row?.national_id));
      if (mappedClientId) {
        matchingClientIds.add(mappedClientId);
      }
    }

    return { data: matchingClientIds, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch all clients (excluding soft-deleted)
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function fetchClients(): Promise<{ data: Client[] | null; error: any }> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error || !data) {
      return { data, error };
    }

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data, error: null };
    }

    const officerLoanType = scopeContext.creditOfficerLoanType;
    if (!officerLoanType) {
      return { data: [], error: null };
    }

    const { data: matchingClientIds, error: matchingError } =
      await fetchMatchingClientIdsForLoanType(officerLoanType);
    if (matchingError || !matchingClientIds) {
      return { data: null, error: matchingError ?? { message: 'Failed to resolve portfolio clients' } };
    }

    const filtered = (data as Client[]).filter((client) =>
      isClientVisibleForPortfolio(client, matchingClientIds, scopeContext.userId)
    );

    return { data: filtered, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single client by ID (excluding soft-deleted)
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function fetchClient(id: string): Promise<{ data: Client | null; error: any }> {
  try {
    const { data: scopeContext, error: scopeError } = await getPortfolioScopeContext();
    if (scopeError || !scopeContext) {
      return { data: null, error: scopeError ?? { message: 'Unable to resolve user scope' } };
    }

    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .single();

    if (error || !data) {
      return { data: null, error };
    }

    if (!isCreditOfficerPortfolioScoped(scopeContext)) {
      return { data, error: null };
    }

    const officerLoanType = scopeContext.creditOfficerLoanType;
    if (!officerLoanType) {
      return { data: null, error: { message: 'Client not found' } };
    }

    const { data: matchingClientIds, error: matchingError } =
      await fetchMatchingClientIdsForLoanType(officerLoanType);
    if (matchingError || !matchingClientIds) {
      return { data: null, error: matchingError ?? { message: 'Failed to resolve portfolio clients' } };
    }

    const visible = isClientVisibleForPortfolio(data as Client, matchingClientIds, scopeContext.userId);
    if (!visible) {
      return { data: null, error: { message: 'Client not found' } };
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a new client
 * Sets created_by_user_id from the authenticated user's ID
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function createClient(clientData: CreateClientData): Promise<{ data: Client | null; error: any }> {
  try {
    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();
    
    if (userError || !user) {
      return {
        data: null,
        error: {
          message: 'User not authenticated',
        },
      };
    }

    const { data, error } = await supabase
      .from('clients')
      .insert({
        ...clientData,
        created_by_user_id: user.id,
        nationality: clientData.nationality || 'Malawian',
        preferred_contact_method: clientData.preferred_contact_method || 'email',
        dependents: clientData.dependents ?? 0,
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a client
 * Credit officers can only update clients they created
 * Admins can update any client
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function updateClient(
  id: string,
  clientData: UpdateClientData
): Promise<{ data: Client | null; error: any }> {
  try {
    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();
    
    if (userError || !user) {
      return {
        data: null,
        error: {
          message: 'User not authenticated',
        },
      };
    }

    // Fetch user's role from users table
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .single();

    if (profileError || !userProfile) {
      return {
        data: null,
        error: {
          message: 'Failed to verify user permissions',
        },
      };
    }

    // If user is credit_officer, verify they created this client
    if (userProfile.role === 'credit_officer') {
      const { data: client, error: clientFetchError } = await supabase
        .from('clients')
        .select('created_by_user_id')
        .eq('id', id)
        .single();

      if (clientFetchError || !client) {
        return {
          data: null,
          error: {
            message: 'Client not found',
          },
        };
      }

      if (client.created_by_user_id !== user.id) {
        return {
          data: null,
          error: {
            message: 'You can only edit clients you created',
          },
        };
      }
    }

    // Filter out undefined values to avoid sending them to Supabase
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    // Only include defined fields in the update
    Object.keys(clientData).forEach((key) => {
      const value = (clientData as any)[key];
      if (value !== undefined) {
        updateData[key] = value;
      }
    });

    const { data, error } = await supabase
      .from('clients')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Soft delete a client (set deleted_at)
 * Only admins and super admins can delete clients
 * Uses regular supabase client - RLS policies handle permissions
 */
export async function deleteClient(id: string): Promise<{ error: any }> {
  try {
    // Get the current authenticated user
    const { user, error: userError } = await getCurrentUserNetworkAware();
    
    if (userError || !user) {
      return {
        error: {
          message: 'User not authenticated',
        },
      };
    }

    // Verify user has elevated role for deletion.
    const { data: userProfile, error: profileError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .is('deleted_at', null)
      .single();

    const canDelete = userProfile?.role === 'admin' || userProfile?.role === 'super_admin';
    if (profileError || !userProfile || !canDelete) {
      return {
        error: {
          message: 'Only admins and super admins can delete clients',
        },
      };
    }

    // Soft delete the client
    const { error } = await supabase
      .from('clients')
      .update({
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null);

    return { error };
  } catch (error) {
    return { error };
  }
}
