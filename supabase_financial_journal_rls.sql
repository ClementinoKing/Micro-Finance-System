-- ============================================
-- RLS Policies for Financial Journal Table
-- ============================================
-- Run this in your Supabase SQL Editor
-- This enables Row Level Security for financial journal entries

-- Step 1: Enable RLS on the financial_journal table (if not already enabled)
ALTER TABLE financial_journal ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view financial journals" ON financial_journal;
DROP POLICY IF EXISTS "All authenticated users can create financial journals" ON financial_journal;
DROP POLICY IF EXISTS "Admin and credit officers can update financial journals" ON financial_journal;

-- Step 3: Create policy to allow all authenticated users to view financial journals
CREATE POLICY "All authenticated users can view financial journals"
ON financial_journal
FOR SELECT
USING (auth.role() = 'authenticated');

-- Step 4: Create policy to allow all authenticated users to create financial journals
CREATE POLICY "All authenticated users can create financial journals"
ON financial_journal
FOR INSERT
WITH CHECK (auth.role() = 'authenticated');

-- Step 5: Create policy to allow admin and credit_officer to update financial journals (for posting)
CREATE POLICY "Admin and credit officers can update financial journals"
ON financial_journal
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
-- RLS Policies for Financial Journal Entries Table
-- ============================================

-- Step 1: Enable RLS on the financial_journal_entries table (if not already enabled)
ALTER TABLE financial_journal_entries ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing policies if they exist (to avoid conflicts)
DROP POLICY IF EXISTS "All authenticated users can view journal entries" ON financial_journal_entries;
DROP POLICY IF EXISTS "All authenticated users can create journal entries" ON financial_journal_entries;

-- Step 3: Create policy to allow all authenticated users to view journal entries
CREATE POLICY "All authenticated users can view journal entries"
ON financial_journal_entries
FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM financial_journal
    WHERE financial_journal.id = financial_journal_entries.journal_id
  )
);

-- Step 4: Create policy to allow all authenticated users to create journal entries
CREATE POLICY "All authenticated users can create journal entries"
ON financial_journal_entries
FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM financial_journal
    WHERE financial_journal.id = financial_journal_entries.journal_id
  )
);

-- ============================================
-- Verify the policies were created
-- ============================================
-- Run this to see all policies:
-- SELECT * FROM pg_policies WHERE tablename IN ('financial_journal', 'financial_journal_entries');

