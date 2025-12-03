-- ============================================
-- RLS Policies for Users Table
-- ============================================
-- Run this in your Supabase SQL Editor
-- This enables Row Level Security and allows users to read their own profile

-- Step 1: Enable RLS on the users table (if not already enabled)
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policy if it exists (to avoid conflicts)
DROP POLICY IF EXISTS "Users can read own profile" ON users;

-- Step 3: Create policy to allow users to read their own profile
CREATE POLICY "Users can read own profile"
ON users
FOR SELECT
USING (auth.uid() = id);

-- Step 4: Drop existing update policy if it exists (to avoid conflicts)
DROP POLICY IF EXISTS "Users can update own name" ON users;

-- Step 5: Create policy to allow users to update their own name
-- This allows users to update their name and updated_at fields
-- Note: This policy allows updating any field on their own record
-- For more security, you could create a trigger or use the RPC function instead
CREATE POLICY "Users can update own name"
ON users
FOR UPDATE
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- ============================================
-- Verify the policies were created
-- ============================================
-- Run this to see all policies on the users table:
-- SELECT * FROM pg_policies WHERE tablename = 'users';

-- ============================================
-- RLS Policies for Clients Table
-- ============================================
-- Run this in your Supabase SQL Editor
-- This enables Row Level Security and allows authenticated users to manage clients

-- Step 1: Enable RLS on the clients table (if not already enabled)
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view clients" ON clients;
DROP POLICY IF EXISTS "Admin and credit officers can create clients" ON clients;
DROP POLICY IF EXISTS "Admin and credit officers can update clients" ON clients;

-- Step 3: Create policy to allow all authenticated users to view clients (excluding soft-deleted)
CREATE POLICY "All authenticated users can view clients"
ON clients
FOR SELECT
USING (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
);

-- Step 4: Create policy to allow admin and credit_officer roles to create clients
CREATE POLICY "Admin and credit officers can create clients"
ON clients
FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
);

-- Step 5: Create policy to allow admin and credit_officer roles to update clients
-- Admins can update any client, credit officers can only update clients they created
-- This policy covers both regular updates and soft deletes (setting deleted_at)
CREATE POLICY "Admin and credit officers can update clients"
ON clients
FOR UPDATE
USING (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.deleted_at IS NULL
    AND (
      users.role = 'admin' 
      OR (users.role = 'credit_officer' AND clients.created_by_user_id = auth.uid())
    )
  )
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.deleted_at IS NULL
    AND (
      users.role = 'admin' 
      OR (users.role = 'credit_officer' AND clients.created_by_user_id = auth.uid())
    )
  )
);

-- ============================================
-- Verify the policies were created
-- ============================================
-- Run this to see all policies on the clients table:
-- SELECT * FROM pg_policies WHERE tablename = 'clients';

-- ============================================
-- RLS Policies for Loan Products Table
-- ============================================
-- Run this in your Supabase SQL Editor
-- This enables Row Level Security for loan products

-- Step 1: Enable RLS on the loan_products table (if not already enabled)
ALTER TABLE loan_products ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view loan products" ON loan_products;
DROP POLICY IF EXISTS "Admin can manage loan products" ON loan_products;

-- Step 3: Create policy to allow all authenticated users to view active loan products
CREATE POLICY "All authenticated users can view loan products"
ON loan_products
FOR SELECT
USING (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
);

-- Step 4: Create policy to allow admin to manage loan products
CREATE POLICY "Admin can manage loan products"
ON loan_products
FOR ALL
USING (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role = 'admin'
    AND users.deleted_at IS NULL
  )
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role = 'admin'
    AND users.deleted_at IS NULL
  )
);

-- ============================================
-- RLS Policies for Loan Applications Table
-- ============================================
-- Run this in your Supabase SQL Editor
-- This enables Row Level Security for loan applications

-- Step 1: Enable RLS on the loan_applications table (if not already enabled)
ALTER TABLE loan_applications ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view loan applications" ON loan_applications;
DROP POLICY IF EXISTS "All authenticated users can create loan applications" ON loan_applications;
DROP POLICY IF EXISTS "Users can update their own applications" ON loan_applications;
DROP POLICY IF EXISTS "Admin and credit officers can update any application" ON loan_applications;
DROP POLICY IF EXISTS "Admin and credit officers can delete applications" ON loan_applications;

-- Step 3: Create policy to allow all authenticated users to view applications (excluding soft-deleted)
CREATE POLICY "All authenticated users can view loan applications"
ON loan_applications
FOR SELECT
USING (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
);

-- Step 4: Create policy to allow all authenticated users to create applications (draft status)
CREATE POLICY "All authenticated users can create loan applications"
ON loan_applications
FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated' 
  AND status = 'draft'
);

-- Step 5: Create policy to allow users to update their own draft applications
CREATE POLICY "Users can update their own applications"
ON loan_applications
FOR UPDATE
USING (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
  AND (
    status = 'draft' 
    AND submitted_by_user_id = auth.uid()
  )
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND deleted_at IS NULL
);

-- Step 6: Create policy to allow admin and credit_officer to update any application (for status changes)
CREATE POLICY "Admin and credit officers can update any application"
ON loan_applications
FOR UPDATE
USING (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
  AND deleted_at IS NULL
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
);

-- Step 7: Create policy to allow admin and credit_officer to soft-delete applications
CREATE POLICY "Admin and credit officers can delete applications"
ON loan_applications
FOR UPDATE
USING (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
  AND deleted_at IS NULL
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
);

-- ============================================
-- RLS Policies for Loan Application Status History Table
-- ============================================
-- Run this in your Supabase SQL Editor

-- Step 1: Enable RLS on the loan_application_status_history table (if not already enabled)
ALTER TABLE loan_application_status_history ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view status history" ON loan_application_status_history;
DROP POLICY IF EXISTS "All authenticated users can create status history" ON loan_application_status_history;

-- Step 3: Create policy to allow all authenticated users to view status history
CREATE POLICY "All authenticated users can view status history"
ON loan_application_status_history
FOR SELECT
USING (auth.role() = 'authenticated');

-- Step 4: Create policy to allow all authenticated users to create status history (for status changes)
CREATE POLICY "All authenticated users can create status history"
ON loan_application_status_history
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

-- ============================================
-- RLS Policies for Loan Extension Requests Table
-- ============================================
-- Run this in your Supabase SQL Editor

-- Step 1: Enable RLS on the loan_extension_requests table (if not already enabled)
ALTER TABLE loan_extension_requests ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view extension requests" ON loan_extension_requests;
DROP POLICY IF EXISTS "All authenticated users can create extension requests" ON loan_extension_requests;
DROP POLICY IF EXISTS "Admin and credit officers can update extension requests" ON loan_extension_requests;

-- Step 3: Create policy to allow all authenticated users to view extension requests
CREATE POLICY "All authenticated users can view extension requests"
ON loan_extension_requests
FOR SELECT
USING (auth.role() = 'authenticated');

-- Step 4: Create policy to allow all authenticated users to create extension requests
CREATE POLICY "All authenticated users can create extension requests"
ON loan_extension_requests
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

-- Step 5: Create policy to allow admin and credit_officer to update extension requests (approve/reject)
CREATE POLICY "Admin and credit officers can update extension requests"
ON loan_extension_requests
FOR UPDATE
USING (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
)
WITH CHECK (
  auth.role() = 'authenticated' 
  AND EXISTS (
    SELECT 1 FROM users 
    WHERE users.id = auth.uid() 
    AND users.role IN ('admin', 'credit_officer')
    AND users.deleted_at IS NULL
  )
);

-- ============================================
-- Verify the policies were created
-- ============================================
-- Run this to see all policies:
-- SELECT * FROM pg_policies WHERE tablename IN ('loan_products', 'loan_applications', 'loan_application_status_history', 'loan_extension_requests');



