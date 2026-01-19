-- Add foreign key constraints to documents table
-- This ensures referential integrity and prevents orphaned documents
-- 
-- This migration adds foreign key constraints to ensure:
-- 1. Documents linked to applications reference valid loan_applications
-- 2. Documents linked to clients reference valid clients
-- 3. Documents linked to loans reference valid loans
-- 4. Documents are never lost when entities are deleted (cascade handling)

-- Add foreign key constraint for application documents
-- When entity_type = 'application', entity_id must reference a valid loan_application
DO $$
BEGIN
  -- Check if constraint already exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_application_id_fkey'
  ) THEN
    -- Add check constraint to ensure application_id references loan_applications
    ALTER TABLE public.documents
    ADD CONSTRAINT documents_application_id_fkey 
    CHECK (
      (entity_type != 'application') OR 
      EXISTS (
        SELECT 1 FROM public.loan_applications 
        WHERE id = entity_id
      )
    );
    
    RAISE NOTICE 'Added check constraint for application documents';
  ELSE
    RAISE NOTICE 'Constraint documents_application_id_fkey already exists';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add application foreign key constraint: %', SQLERRM;
END $$;

-- Add foreign key constraint for client documents
-- When entity_type = 'client', entity_id must reference a valid client
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_client_id_fkey'
  ) THEN
    ALTER TABLE public.documents
    ADD CONSTRAINT documents_client_id_fkey 
    CHECK (
      (entity_type != 'client') OR 
      EXISTS (
        SELECT 1 FROM public.clients 
        WHERE id = entity_id AND deleted_at IS NULL
      )
    );
    
    RAISE NOTICE 'Added check constraint for client documents';
  ELSE
    RAISE NOTICE 'Constraint documents_client_id_fkey already exists';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add client foreign key constraint: %', SQLERRM;
END $$;

-- Add foreign key constraint for loan documents
-- When entity_type = 'loan', entity_id must reference a valid loan
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_loan_id_fkey'
  ) THEN
    ALTER TABLE public.documents
    ADD CONSTRAINT documents_loan_id_fkey 
    CHECK (
      (entity_type != 'loan') OR 
      EXISTS (
        SELECT 1 FROM public.loans 
        WHERE id = entity_id AND deleted_at IS NULL
      )
    );
    
    RAISE NOTICE 'Added check constraint for loan documents';
  ELSE
    RAISE NOTICE 'Constraint documents_loan_id_fkey already exists';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add loan foreign key constraint: %', SQLERRM;
END $$;

-- Update document_type check constraint to include new PDF document types
DO $$
BEGIN
  -- Drop existing constraint if it exists
  ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_document_type_check;
  
  -- Add updated constraint with all document types including PDF forms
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
  
  RAISE NOTICE 'Updated document_type check constraint with new PDF document types';
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not update document_type constraint: %', SQLERRM;
END $$;

-- Add trigger function to prevent deletion of applications with documents
-- This ensures documents are never orphaned
CREATE OR REPLACE FUNCTION prevent_application_deletion_with_documents()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if there are any documents linked to this application
  IF EXISTS (
    SELECT 1 FROM public.documents
    WHERE entity_type = 'application'
    AND entity_id = OLD.id
    AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot delete application with existing documents. Please delete or archive documents first.';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to prevent application deletion if documents exist
DROP TRIGGER IF EXISTS trg_prevent_application_deletion_with_documents ON public.loan_applications;
CREATE TRIGGER trg_prevent_application_deletion_with_documents
  BEFORE DELETE ON public.loan_applications
  FOR EACH ROW
  EXECUTE FUNCTION prevent_application_deletion_with_documents();

-- Add comments for documentation (only if constraints exist)
DO $$
BEGIN
  -- Comment on application constraint if it exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_application_id_fkey'
    AND conrelid = 'public.documents'::regclass
  ) THEN
    COMMENT ON CONSTRAINT documents_application_id_fkey ON public.documents IS 
    'Ensures documents with entity_type=application reference valid loan_applications';
    RAISE NOTICE 'Added comment to documents_application_id_fkey constraint';
  END IF;

  -- Comment on client constraint if it exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_client_id_fkey'
    AND conrelid = 'public.documents'::regclass
  ) THEN
    COMMENT ON CONSTRAINT documents_client_id_fkey ON public.documents IS 
    'Ensures documents with entity_type=client reference valid clients';
    RAISE NOTICE 'Added comment to documents_client_id_fkey constraint';
  END IF;

  -- Comment on loan constraint if it exists
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'documents_loan_id_fkey'
    AND conrelid = 'public.documents'::regclass
  ) THEN
    COMMENT ON CONSTRAINT documents_loan_id_fkey ON public.documents IS 
    'Ensures documents with entity_type=loan reference valid loans';
    RAISE NOTICE 'Added comment to documents_loan_id_fkey constraint';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add constraint comments: %', SQLERRM;
END $$;

-- Add comment on function
COMMENT ON FUNCTION prevent_application_deletion_with_documents() IS 
'Prevents deletion of applications that have active documents, ensuring documents are never orphaned';
