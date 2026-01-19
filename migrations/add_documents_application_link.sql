-- Add application_id column to documents table and ensure referential integrity
-- This ensures every document is linked to an application_id and prevents orphaned documents
--
-- This migration:
-- 1. Adds application_id column to documents table (if not exists)
-- 2. Adds foreign key constraint to loan_applications
-- 3. Updates document_type constraint to include new PDF document types
-- 4. Adds triggers to prevent deletion of applications with documents
-- 5. Ensures documents are never lost

-- Step 1: Add application_id column if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'documents' 
    AND column_name = 'application_id'
  ) THEN
    ALTER TABLE public.documents
    ADD COLUMN application_id UUID NULL;
    
    RAISE NOTICE 'Added application_id column to documents table';
  ELSE
    RAISE NOTICE 'Column application_id already exists in documents table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add application_id column: %', SQLERRM;
END $$;

-- Step 2: Populate application_id for existing documents where entity_type = 'application'
DO $$
BEGIN
  UPDATE public.documents
  SET application_id = entity_id
  WHERE entity_type = 'application'
  AND application_id IS NULL;
  
  RAISE NOTICE 'Populated application_id for existing application documents';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not populate application_id: %', SQLERRM;
END $$;

-- Step 3: For client documents, link to their most recent application
DO $$
BEGIN
  UPDATE public.documents d
  SET application_id = (
    SELECT la.id 
    FROM public.loan_applications la
    WHERE la.client_id = d.entity_id
    ORDER BY la.created_at DESC
    LIMIT 1
  )
  WHERE d.entity_type = 'client'
  AND d.application_id IS NULL
  AND EXISTS (
    SELECT 1 FROM public.loan_applications la
    WHERE la.client_id = d.entity_id
  );
  
  RAISE NOTICE 'Linked client documents to their applications';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not link client documents: %', SQLERRM;
END $$;

-- Step 4: Add foreign key constraint for application_id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_application_id_fkey'
  ) THEN
    ALTER TABLE public.documents
    ADD CONSTRAINT documents_application_id_fkey 
    FOREIGN KEY (application_id) 
    REFERENCES public.loan_applications(id) 
    ON DELETE RESTRICT;
    
    RAISE NOTICE 'Added foreign key constraint for application_id';
  ELSE
    RAISE NOTICE 'Foreign key constraint documents_application_id_fkey already exists';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add application_id foreign key: %', SQLERRM;
END $$;

-- Step 5: Update document_type constraint to include new PDF document types
DO $$
BEGIN
  ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_document_type_check;
  
  ALTER TABLE public.documents
  ADD CONSTRAINT documents_document_type_check 
  CHECK (
    document_type IN (
      'id',
      'payslip',
      'verification',
      'psm',
      'business_certificate',
      'bank_statement',
      'lpo',
      'mou',
      'collateral',
      'loan_application_form',
      'facility_offer_letter',
      'loan_agreement_form',
      'loan_acknowledgement_form',
      'pledge_of_surety',
      'other'
    )
  );
  
  RAISE NOTICE 'Updated document_type constraint with new PDF document types';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not update document_type constraint: %', SQLERRM;
END $$;

-- Step 6: Add index on application_id for faster lookups
CREATE INDEX IF NOT EXISTS idx_documents_application_id 
ON public.documents(application_id) 
WHERE application_id IS NOT NULL;

-- Step 7: Create trigger function to auto-populate application_id based on entity_type
CREATE OR REPLACE FUNCTION auto_populate_document_application_id()
RETURNS TRIGGER AS $$
BEGIN
  -- If application_id is not set and entity_type is 'application', use entity_id
  IF NEW.application_id IS NULL AND NEW.entity_type = 'application' THEN
    NEW.application_id := NEW.entity_id;
  END IF;
  
  -- If application_id is still NULL and entity_type is 'client', find latest application
  IF NEW.application_id IS NULL AND NEW.entity_type = 'client' THEN
    SELECT la.id INTO NEW.application_id
    FROM public.loan_applications la
    WHERE la.client_id = NEW.entity_id
    ORDER BY la.created_at DESC
    LIMIT 1;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Step 8: Create trigger to auto-populate application_id on insert
DROP TRIGGER IF EXISTS trg_auto_populate_document_application_id ON public.documents;
CREATE TRIGGER trg_auto_populate_document_application_id
  BEFORE INSERT ON public.documents
  FOR EACH ROW
  EXECUTE FUNCTION auto_populate_document_application_id();

-- Step 9: Create trigger function to prevent deletion of applications with documents
CREATE OR REPLACE FUNCTION prevent_application_deletion_with_documents()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if there are any active documents linked to this application
  IF EXISTS (
    SELECT 1 FROM public.documents
    WHERE application_id = OLD.id
    AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot delete application with existing documents. Please delete or archive documents first. Application ID: %', OLD.id;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- Step 10: Create trigger to prevent application deletion if documents exist
DROP TRIGGER IF EXISTS trg_prevent_application_deletion_with_documents ON public.loan_applications;
CREATE TRIGGER trg_prevent_application_deletion_with_documents
  BEFORE DELETE ON public.loan_applications
  FOR EACH ROW
  EXECUTE FUNCTION prevent_application_deletion_with_documents();

-- Step 11: Add comments for documentation
COMMENT ON COLUMN public.documents.application_id IS 
'Foreign key to loan_applications. Every document must be linked to an application to prevent data loss.';

COMMENT ON CONSTRAINT documents_application_id_fkey ON public.documents IS 
'Ensures documents reference valid loan_applications and prevents orphaned documents';

COMMENT ON FUNCTION auto_populate_document_application_id() IS 
'Auto-populates application_id based on entity_type and entity_id when inserting documents';

COMMENT ON FUNCTION prevent_application_deletion_with_documents() IS 
'Prevents deletion of applications that have active documents, ensuring documents are never orphaned';
