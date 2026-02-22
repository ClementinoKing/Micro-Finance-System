-- Remove duplicate repayment confirmation triggers that can apply loan totals multiple times.
-- Keep one canonical trigger-based sync path only.

DROP TRIGGER IF EXISTS trg_on_repayment_confirm ON public.repayments;
DROP TRIGGER IF EXISTS trg_repayment_confirm ON public.repayments;
DROP TRIGGER IF EXISTS trg_sync_loan_on_repayment_confirmed ON public.repayments;

CREATE OR REPLACE FUNCTION public.on_repayment_confirmed_sync_loan()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'confirmed' AND (OLD.status IS DISTINCT FROM NEW.status) THEN
      PERFORM public.sync_loan_from_confirmed_repayment(NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_loan_on_repayment_confirmed
AFTER INSERT OR UPDATE OF status
ON public.repayments
FOR EACH ROW
EXECUTE FUNCTION public.on_repayment_confirmed_sync_loan();

REVOKE ALL ON FUNCTION public.on_repayment_confirmed_sync_loan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.on_repayment_confirmed_sync_loan() TO authenticated;
