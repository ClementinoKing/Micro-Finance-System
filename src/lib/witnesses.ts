import { supabase } from './supabase';

export interface Witness {
  id: string;
  application_id: string;
  name: string;
  signature: string | null;
  occupation: string | null;
  phone: string | null;
  address: string | null;
  date: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateWitnessData {
  application_id: string;
  name: string;
  signature?: string | null;
  occupation?: string | null;
  phone?: string | null;
  address?: string | null;
  date?: string | null;
}

export interface UpdateWitnessData {
  name?: string;
  signature?: string | null;
  occupation?: string | null;
  phone?: string | null;
  address?: string | null;
  date?: string | null;
}

/**
 * Fetch all witnesses for a specific application
 */
export async function fetchWitnessesByApplication(
  applicationId: string
): Promise<{ data: Witness[] | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('witnesses')
      .select('*')
      .eq('application_id', applicationId)
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch a single witness by ID
 */
export async function fetchWitness(id: string): Promise<{ data: Witness | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('witnesses')
      .select('*')
      .eq('id', id)
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a new witness
 */
export async function createWitness(
  witnessData: CreateWitnessData
): Promise<{ data: Witness | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('witnesses')
      .insert({
        ...witnessData,
        date: witnessData.date || new Date().toISOString().split('T')[0],
      })
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a witness
 */
export async function updateWitness(
  id: string,
  witnessData: UpdateWitnessData
): Promise<{ data: Witness | null; error: any }> {
  try {
    // Filter out undefined values
    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    Object.keys(witnessData).forEach((key) => {
      const value = (witnessData as any)[key];
      if (value !== undefined) {
        updateData[key] = value;
      }
    });

    const { data, error } = await supabase
      .from('witnesses')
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
 * Delete a witness
 */
export async function deleteWitness(id: string): Promise<{ error: any }> {
  try {
    const { error } = await supabase.from('witnesses').delete().eq('id', id);

    return { error };
  } catch (error) {
    return { error };
  }
}

/**
 * Delete all witnesses for an application
 */
export async function deleteWitnessesByApplication(
  applicationId: string
): Promise<{ error: any }> {
  try {
    const { error } = await supabase
      .from('witnesses')
      .delete()
      .eq('application_id', applicationId);

    return { error };
  } catch (error) {
    return { error };
  }
}
