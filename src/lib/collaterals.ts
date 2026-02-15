import { getCurrentUserNetworkAware, supabase } from './supabase';

export interface Collateral {
  id: string;
  application_id: string;
  collateral_type: string;
  description: string | null;
  assessed_value: number;
  endorsed: boolean;
  endorsement_date: string | null;
  location: string | null;
  registration_number: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateCollateralData {
  application_id: string;
  collateral_type: string;
  description?: string | null;
  assessed_value: number;
  endorsed?: boolean;
  endorsement_date?: string | null;
  location?: string | null;
  registration_number?: string | null;
}

export interface UpdateCollateralData {
  collateral_type?: string;
  description?: string | null;
  assessed_value?: number;
  endorsed?: boolean;
  endorsement_date?: string | null;
  location?: string | null;
  registration_number?: string | null;
}

/**
 * Fetch all collaterals for an application
 */
export async function fetchCollaterals(
  applicationId: string
): Promise<{ data: Collateral[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('collaterals')
      .select('*')
      .eq('application_id', applicationId)
      .order('created_at', { ascending: true });

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single collateral by ID
 */
export async function fetchCollateral(
  id: string
): Promise<{ data: Collateral | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('collaterals')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a single collateral record
 */
export async function createCollateral(
  data: CreateCollateralData
): Promise<{ data: Collateral | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: collateral, error } = await supabase
      .from('collaterals')
      .insert({
        ...data,
        endorsed: data.endorsed || false,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: collateral, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Bulk create collaterals (for form submission)
 */
export async function createCollaterals(
  applicationId: string,
  collaterals: Omit<CreateCollateralData, 'application_id'>[]
): Promise<{ data: Collateral[] | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const collateralsToInsert = collaterals.map((collateral) => ({
      ...collateral,
      application_id: applicationId,
      endorsed: collateral.endorsed || false,
    }));

    const { data, error } = await supabase
      .from('collaterals')
      .insert(collateralsToInsert)
      .select();

    if (error) {
      return { data: null, error };
    }

    return { data: data || [], error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a collateral record
 */
export async function updateCollateral(
  id: string,
  data: UpdateCollateralData
): Promise<{ data: Collateral | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const { data: collateral, error } = await supabase
      .from('collaterals')
      .update({
        ...data,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: collateral, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Endorse a collateral (mark as endorsed with date)
 */
export async function endorseCollateral(
  id: string,
  endorsementDate?: string
): Promise<{ data: Collateral | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        data: null,
        error: { message: 'User not authenticated' },
      };
    }

    const date = endorsementDate || new Date().toISOString().split('T')[0];

    const { data: collateral, error } = await supabase
      .from('collaterals')
      .update({
        endorsed: true,
        endorsement_date: date,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    return { data: collateral, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Delete a collateral record (hard delete)
 */
export async function deleteCollateral(
  id: string
): Promise<{ error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();

    if (userError || !user) {
      return {
        error: { message: 'User not authenticated' },
      };
    }

    const { error } = await supabase
      .from('collaterals')
      .delete()
      .eq('id', id);

    return { error };
  } catch (error) {
    return { error };
  }
}
