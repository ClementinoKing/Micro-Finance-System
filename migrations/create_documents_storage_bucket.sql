-- Create storage bucket for documents
-- This migration creates a storage bucket and sets up RLS policies for document uploads
-- 
-- IMPORTANT NOTES:
-- 1. Storage policies require elevated permissions. If you get permission errors,
--    create the bucket and policies manually via Supabase Dashboard:
--    Storage → Buckets → New bucket → Create "documents" bucket
--    Then go to Policies tab and create policies manually
--
-- 2. If bucket creation fails, you can create it manually via Dashboard:
--    - Name: documents
--    - Public: true
--    - File size limit: 10485760 (10MB)
--    - Allowed MIME types: PDF, Images, Word, Excel
--
-- 3. This migration will attempt to create the bucket and policies, but will
--    gracefully handle permission errors

-- Step 1: Create the storage bucket (if it doesn't exist)
-- Note: This may fail if you don't have permission. Create manually via Dashboard if needed.
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'documents',
    'documents',
    true, -- Public bucket so documents can be accessed via public URLs
    10485760, -- 10MB file size limit (10 * 1024 * 1024 bytes)
    ARRAY[
      'application/pdf',
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
  )
  ON CONFLICT (id) DO NOTHING;
  
  RAISE NOTICE 'Bucket "documents" created or already exists';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Insufficient privileges to create bucket. Please create manually via Dashboard: Storage → Buckets → New bucket';
WHEN OTHERS THEN
  RAISE NOTICE 'Error creating bucket: %. Please create manually via Dashboard.', SQLERRM;
END $$;

-- Step 2: Enable RLS on storage.objects if not already enabled
DO $$
BEGIN
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  RAISE NOTICE 'RLS enabled on storage.objects';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not enable RLS on storage.objects: %. This may be normal if already enabled.', SQLERRM;
END $$;

-- Step 3: Drop existing policies if they exist (to allow re-running migration)
DO $$
BEGIN
  DROP POLICY IF EXISTS "Allow authenticated users to upload documents" ON storage.objects;
  DROP POLICY IF EXISTS "Allow users to update their own documents" ON storage.objects;
  DROP POLICY IF EXISTS "Allow users to delete documents" ON storage.objects;
  DROP POLICY IF EXISTS "Allow public read access to documents" ON storage.objects;
  DROP POLICY IF EXISTS "Allow authenticated users to read documents" ON storage.objects;
  RAISE NOTICE 'Dropped existing policies (if any)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not drop existing policies: %. This may be normal if policies do not exist.', SQLERRM;
END $$;

-- Step 4: Create Storage Policies
-- Note: These may fail due to permissions. If so, create them manually via Dashboard.

-- Policy 1: Allow authenticated users to upload files to applications, clients, or loans folders
DO $$
BEGIN
  CREATE POLICY "Allow authenticated users to upload documents"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'documents' AND (
      -- Allow uploads to applications folder: applications/{applicationId}/filename
      (storage.foldername(name))[1] = 'applications' OR
      -- Allow uploads to clients folder: clients/{clientId}/filename
      (storage.foldername(name))[1] = 'clients' OR
      -- Allow uploads to loans folder: loans/{loanId}/filename
      (storage.foldername(name))[1] = 'loans'
    )
  );
  RAISE NOTICE 'Created policy: Allow authenticated users to upload documents';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Insufficient privileges to create upload policy. Create manually via Dashboard: Storage → Buckets → documents → Policies → New Policy';
WHEN duplicate_object THEN
  RAISE NOTICE 'Policy "Allow authenticated users to upload documents" already exists';
WHEN OTHERS THEN
  RAISE WARNING 'Could not create upload policy: %. Create manually via Dashboard.', SQLERRM;
END $$;

-- Policy 2: Allow public read access to documents (since bucket is public)
DO $$
BEGIN
  CREATE POLICY "Allow public read access to documents"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'documents');
  RAISE NOTICE 'Created policy: Allow public read access to documents';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Insufficient privileges to create public read policy. Create manually via Dashboard.';
WHEN duplicate_object THEN
  RAISE NOTICE 'Policy "Allow public read access to documents" already exists';
WHEN OTHERS THEN
  RAISE WARNING 'Could not create public read policy: %. Create manually via Dashboard.', SQLERRM;
END $$;

-- Policy 3: Allow authenticated users to read documents
DO $$
BEGIN
  CREATE POLICY "Allow authenticated users to read documents"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'documents');
  RAISE NOTICE 'Created policy: Allow authenticated users to read documents';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Insufficient privileges to create authenticated read policy. Create manually via Dashboard.';
WHEN duplicate_object THEN
  RAISE NOTICE 'Policy "Allow authenticated users to read documents" already exists';
WHEN OTHERS THEN
  RAISE WARNING 'Could not create authenticated read policy: %. Create manually via Dashboard.', SQLERRM;
END $$;

-- Policy 4: Allow authenticated users to delete documents
DO $$
BEGIN
  CREATE POLICY "Allow users to delete documents"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'documents' AND (
      -- Admins can delete any document
      EXISTS (
        SELECT 1 FROM public.users
        WHERE id = auth.uid()
        AND role = 'admin'
        AND deleted_at IS NULL
      ) OR
      -- For applications: check if user created the application
      ((storage.foldername(name))[1] = 'applications' AND EXISTS (
        SELECT 1 FROM public.loan_applications
        WHERE id::text = (storage.foldername(name))[2]
        AND created_by_user_id = auth.uid()
      )) OR
      -- For clients: check if user created the client
      ((storage.foldername(name))[1] = 'clients' AND EXISTS (
        SELECT 1 FROM public.clients
        WHERE id::text = (storage.foldername(name))[2]
        AND created_by_user_id = auth.uid()
      ))
    )
  );
  RAISE NOTICE 'Created policy: Allow users to delete documents';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Insufficient privileges to create delete policy. Create manually via Dashboard.';
WHEN duplicate_object THEN
  RAISE NOTICE 'Policy "Allow users to delete documents" already exists';
WHEN OTHERS THEN
  RAISE WARNING 'Could not create delete policy: %. Create manually via Dashboard.', SQLERRM;
END $$;

-- Policy 5: Allow authenticated users to update documents (optional)
DO $$
BEGIN
  CREATE POLICY "Allow users to update their own documents"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'documents' AND (
      -- For applications: check if user created the application or is admin
      ((storage.foldername(name))[1] = 'applications' AND (
        EXISTS (
          SELECT 1 FROM public.loan_applications
          WHERE id::text = (storage.foldername(name))[2]
          AND (created_by_user_id = auth.uid() OR EXISTS (
            SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
          ))
        )
      )) OR
      -- For clients: check if user created the client or is admin
      ((storage.foldername(name))[1] = 'clients' AND (
        EXISTS (
          SELECT 1 FROM public.clients
          WHERE id::text = (storage.foldername(name))[2]
          AND (created_by_user_id = auth.uid() OR EXISTS (
            SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
          ))
        )
      )) OR
      -- For loans: allow if user is admin
      ((storage.foldername(name))[1] = 'loans' AND EXISTS (
        SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
      ))
    )
  )
  WITH CHECK (
    bucket_id = 'documents' AND (
      ((storage.foldername(name))[1] = 'applications' AND (
        EXISTS (
          SELECT 1 FROM public.loan_applications
          WHERE id::text = (storage.foldername(name))[2]
          AND (created_by_user_id = auth.uid() OR EXISTS (
            SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
          ))
        )
      )) OR
      ((storage.foldername(name))[1] = 'clients' AND (
        EXISTS (
          SELECT 1 FROM public.clients
          WHERE id::text = (storage.foldername(name))[2]
          AND (created_by_user_id = auth.uid() OR EXISTS (
            SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
          ))
        )
      )) OR
      ((storage.foldername(name))[1] = 'loans' AND EXISTS (
        SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin' AND deleted_at IS NULL
      ))
    )
  );
  RAISE NOTICE 'Created policy: Allow users to update their own documents';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE WARNING 'Insufficient privileges to create update policy. Create manually via Dashboard.';
WHEN duplicate_object THEN
  RAISE NOTICE 'Policy "Allow users to update their own documents" already exists';
WHEN OTHERS THEN
  RAISE WARNING 'Could not create update policy: %. Create manually via Dashboard.', SQLERRM;
END $$;

-- Final summary message
DO $$
BEGIN
  RAISE NOTICE '========================================';
  RAISE NOTICE 'Storage bucket migration completed';
  RAISE NOTICE '========================================';
  RAISE NOTICE 'If you see any warnings above, please:';
  RAISE NOTICE '1. Go to Supabase Dashboard → Storage → Buckets';
  RAISE NOTICE '2. Create bucket "documents" if it does not exist';
  RAISE NOTICE '3. Go to Policies tab and create missing policies';
  RAISE NOTICE '4. See migrations/SETUP_STORAGE_MANUAL.md for detailed instructions';
  RAISE NOTICE '========================================';
END $$;
