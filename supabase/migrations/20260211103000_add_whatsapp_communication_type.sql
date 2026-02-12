-- Adds WhatsApp as a valid communication type for client_communications.
-- Handles both enum-based and text/check-constraint schemas.

DO $$
DECLARE
  v_udt_name text;
  v_udt_schema text;
  v_is_enum boolean := false;
  v_constraint record;
BEGIN
  SELECT c.udt_name, c.udt_schema
  INTO v_udt_name, v_udt_schema
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'client_communications'
    AND c.column_name = 'communication_type';

  IF v_udt_name IS NULL THEN
    RAISE NOTICE 'Skipping migration: public.client_communications.communication_type not found';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = v_udt_name
      AND n.nspname = v_udt_schema
      AND t.typtype = 'e'
  )
  INTO v_is_enum;

  IF v_is_enum THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE t.typname = v_udt_name
        AND n.nspname = v_udt_schema
        AND e.enumlabel = 'whatsapp'
    ) THEN
      EXECUTE format('ALTER TYPE %I.%I ADD VALUE ''whatsapp''', v_udt_schema, v_udt_name);
    END IF;
  ELSE
    FOR v_constraint IN
      SELECT pc.conname
      FROM pg_constraint pc
      JOIN pg_class tbl ON tbl.oid = pc.conrelid
      JOIN pg_namespace nsp ON nsp.oid = tbl.relnamespace
      WHERE nsp.nspname = 'public'
        AND tbl.relname = 'client_communications'
        AND pc.contype = 'c'
        AND pg_get_constraintdef(pc.oid) ILIKE '%communication_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.client_communications DROP CONSTRAINT %I', v_constraint.conname);
    END LOOP;

    ALTER TABLE public.client_communications
      DROP CONSTRAINT IF EXISTS client_communications_communication_type_check;

    ALTER TABLE public.client_communications
      ADD CONSTRAINT client_communications_communication_type_check
      CHECK (communication_type IN ('email', 'sms', 'whatsapp', 'phone', 'in_person', 'letter'));
  END IF;
END $$;
