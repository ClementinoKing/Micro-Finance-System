-- Add id_type column to documents table
-- This allows storing the type of ID document (national_id, passport, drivers_license)
-- and expiry_date already exists, so we just need to add id_type

DO $$
BEGIN
  -- Add id_type column if it doesn't exist
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
    AND table_name = 'documents' 
    AND column_name = 'id_type'
  ) THEN
    ALTER TABLE public.documents
    ADD COLUMN id_type VARCHAR(20) NULL;
    
    -- Add check constraint for id_type values
    ALTER TABLE public.documents
    ADD CONSTRAINT documents_id_type_check 
    CHECK (
      id_type IS NULL OR 
      id_type IN ('national_id', 'passport', 'drivers_license')
    );
    
    RAISE NOTICE 'Added id_type column to documents table';
  ELSE
    RAISE NOTICE 'Column id_type already exists in documents table';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Could not add id_type column: %', SQLERRM;
END $$;

-- Add index on id_type for faster lookups
CREATE INDEX IF NOT EXISTS idx_documents_id_type 
ON public.documents(id_type) 
WHERE id_type IS NOT NULL;

-- Add comment
COMMENT ON COLUMN public.documents.id_type IS 
'Type of ID document: national_id, passport, or drivers_license. Only applicable when document_type is "id".';
