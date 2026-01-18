import { supabase, supabaseAdmin } from './supabase';
import { sendWelcomeEmail } from './emailService';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'credit_officer';
  credit_officer_loan_type: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
  role: 'admin' | 'credit_officer';
  credit_officer_loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status: 'active' | 'inactive' | 'suspended';
}

export interface UpdateUserData {
  name?: string;
  role?: 'admin' | 'credit_officer' | 'agent';
  credit_officer_loan_type?: 'civil' | 'business' | 'contract' | 'private_employee' | 'group' | null;
  status?: 'active' | 'inactive' | 'suspended';
}

/**
 * Fetch all users (excluding soft-deleted)
 * Uses admin client to bypass RLS for admin operations
 */
export async function fetchUsers(): Promise<{ data: User[] | null; error: any }> {
  try {
    // Use admin client to bypass RLS for admin user management
    const client = supabaseAdmin || supabase;
    
    const { data, error } = await client
      .from('users')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a new user (auth user + public.users record)
 * Uses Supabase Admin API to create users without signing them in.
 * 
 * Note: This requires the service role key. In production, this should ideally
 * be done via a serverless function or backend API to keep the service role key secure.
 */
export async function createUser(userData: CreateUserData): Promise<{ data: User | null; error: any }> {
  try {
    // Check if admin client is available
    if (!supabaseAdmin) {
      return {
        data: null,
        error: {
          message:
            'Service role key not configured. User creation requires VITE_SUPABASE_SERVICE_ROLE_KEY environment variable.',
        },
      };
    }

    // Create the auth user using Admin API
    // This creates the user without signing them in (unlike signUp())
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: userData.email,
      password: userData.password,
      email_confirm: true, // Auto-confirm email so users can login immediately
    });

    if (authError) {
      return { data: null, error: authError };
    }

    if (!authData.user) {
      return { data: null, error: { message: 'Failed to create auth user' } };
    }

    // Create the public.users record using admin client to bypass RLS
    const userRecord: Omit<User, 'id' | 'created_at' | 'updated_at' | 'last_login_at' | 'deleted_at'> = {
      name: userData.name,
      email: userData.email,
      role: userData.role,
      credit_officer_loan_type: userData.credit_officer_loan_type || null,
      status: userData.status,
    };

    const { data, error } = await supabaseAdmin
      .from('users')
      .insert({
        id: authData.user.id,
        ...userRecord,
      })
      .select()
      .single();

    if (error) {
      // If inserting into users fails, we should clean up the auth user
      // However, we can't delete auth users from the client side easily
      // This is a limitation - in production, handle this on the backend
      return { data: null, error };
    }

    // Send welcome email (don't block on this - fail silently)
    sendWelcomeEmail(userData.email, userData.name).catch((emailError) => {
      console.error('Failed to send welcome email:', emailError);
      // Don't fail user creation if email fails
    });

    // No session management needed - user was never signed in!
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a user (excludes id and email)
 * Uses admin client to bypass RLS for admin operations
 */
export async function updateUser(
  id: string,
  userData: UpdateUserData
): Promise<{ data: User | null; error: any }> {
  try {
    // Use admin client to bypass RLS for admin user management
    const client = supabaseAdmin || supabase;
    
    const { data, error } = await client
      .from('users')
      .update({
        ...userData,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .is('deleted_at', null)
      .select()
      .single();

    return { data, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Soft delete a user (set deleted_at)
 * Uses admin client to bypass RLS for admin operations
 */
export async function deleteUser(id: string): Promise<{ error: any }> {
  try {
    // Use admin client to bypass RLS for admin user management
    const client = supabaseAdmin || supabase;
    
    const { error } = await client
      .from('users')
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

