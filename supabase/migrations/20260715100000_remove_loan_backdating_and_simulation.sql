begin;

-- This client has no loan, repayment, penalty, or simulation data. Refuse to
-- continue if that assumption ever becomes false, rather than deleting it.
do $$
declare
  has_rows boolean;
begin
  if to_regclass('public.loan_applications') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'loan_applications'
         and column_name = 'disbursement_date'
     )
     and exists (select 1 from public.loan_applications where disbursement_date is not null)
  then
    raise exception 'Cannot remove loan application disbursement dates while historical values exist';
  end if;

  if to_regclass('public.loans') is not null
     and exists (
       select 1
       from information_schema.columns
       where table_schema = 'public'
         and table_name = 'loans'
         and column_name = 'is_backdated'
     )
     and exists (select 1 from public.loans where is_backdated)
  then
    raise exception 'Cannot remove loans.is_backdated while historical values exist';
  end if;

  if to_regclass('public.simulation_settings') is not null then
    execute 'select exists (select 1 from public.simulation_settings)' into has_rows;
    if has_rows then
      raise exception 'Cannot remove simulation_settings while rows exist';
    end if;
  end if;

  if to_regclass('public.simulation_job_runs') is not null then
    execute 'select exists (select 1 from public.simulation_job_runs)' into has_rows;
    if has_rows then
      raise exception 'Cannot remove simulation_job_runs while rows exist';
    end if;
  end if;
end;
$$;

-- Materialized views cannot be replaced in place when their source function
-- changes, so recreate the PAR30 objects with the actual current date.
drop view if exists public.vw_par30_secure;
drop materialized view if exists public.mv_par30;

create materialized view public.mv_par30 as
select
  l.id as loan_id,
  l.client_id,
  l.product_id,
  sum(case when rs.due_date <= (CURRENT_DATE - 30) and rs.status <> 'paid' then rs.total_amount else 0 end) as past_due_amount,
  sum(case when rs.due_date <= (CURRENT_DATE - 30) then 1 else 0 end) as past_due_count,
  CURRENT_DATE as as_of
from public.loans l
join public.repayment_schedules rs on rs.loan_id = l.id
group by l.id, l.client_id, l.product_id
with no data;

alter materialized view public.mv_par30 owner to postgres;

create view public.vw_par30_secure with (security_barrier = true) as
select loan_id, client_id, product_id, past_due_amount, past_due_count, as_of
from public.mv_par30 m
where public.is_admin_user()
   or (
     public.is_credit_officer_user()
     and exists (
       select 1
       from public.loans l
       where l.id = m.loan_id
         and l.deleted_at is null
     )
   );

alter view public.vw_par30_secure owner to postgres;
grant all on table public.mv_par30 to service_role;
grant all on table public.vw_par30_secure to authenticated, service_role;

-- Remove the only view dependency on the simulation date function before the
-- function itself is dropped.
do $$
declare
  view_row record;
  view_definition text;
begin
  for view_row in
    select c.oid, n.nspname as schema_name, c.relname as view_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'v'
      and n.nspname = 'public'
      and pg_get_viewdef(c.oid, true) ilike '%get_business_date%'
  loop
    view_definition := pg_get_viewdef(view_row.oid, true);
    view_definition := replace(view_definition, 'public.get_business_date()', 'CURRENT_DATE');
    view_definition := replace(view_definition, 'get_business_date()', 'CURRENT_DATE');
    execute format(
      'create or replace view %I.%I as %s',
      view_row.schema_name,
      view_row.view_name,
      view_definition
    );
  end loop;
end;
$$;

-- Convert current-date functions to their final signatures before removing
-- the old date-override signatures.
do $$
declare
  function_definition text;
begin
  select pg_get_functiondef(p.oid)
  into function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'accrue_reducing_balance_penalties_monthly'
    and pg_get_function_identity_arguments(p.oid) = 'p_business_date date';

  if function_definition is not null then
    drop function public.accrue_reducing_balance_penalties_monthly(date);
    function_definition := regexp_replace(
      function_definition,
      '\(p_business_date date DEFAULT [A-Za-z0-9_.]+\(\)\)',
      '()'
    );
    function_definition := replace(function_definition, 'p_business_date', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'public.get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'get_business_date()', 'CURRENT_DATE');
    function_definition := regexp_replace(
      function_definition,
      E'\\n\\s+AND NOT COALESCE\\(l\\.is_backdated, false\\)',
      '',
      'g'
    );
    execute function_definition;
  end if;

  select pg_get_functiondef(p.oid)
  into function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'reconcile_loan_from_factual_tables'
    and pg_get_function_identity_arguments(p.oid) = 'p_loan_id uuid, p_as_of_date date';

  if function_definition is not null then
    drop function public.reconcile_loan_from_factual_tables(uuid, date);
    function_definition := regexp_replace(
      function_definition,
      '\(p_loan_id uuid, p_as_of_date date DEFAULT [A-Za-z0-9_.]+\(\)\)',
      '(p_loan_id uuid)'
    );
    function_definition := replace(function_definition, 'p_as_of_date', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'public.get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'get_business_date()', 'CURRENT_DATE');
    execute function_definition;
  end if;

  select pg_get_functiondef(p.oid)
  into function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'reconcile_reducing_balance_penalty_totals'
    and pg_get_function_identity_arguments(p.oid) = 'p_business_date date';

  if function_definition is not null then
    drop function public.reconcile_reducing_balance_penalty_totals(date);
    function_definition := regexp_replace(
      function_definition,
      '\(p_business_date date DEFAULT [A-Za-z0-9_.]+\(\)\)',
      '()'
    );
    function_definition := replace(function_definition, 'p_business_date', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'public.get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'get_business_date()', 'CURRENT_DATE');
    execute function_definition;
  end if;

  select pg_get_functiondef(p.oid)
  into function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'settle_civil_loan_residual'
    and pg_get_function_identity_arguments(p.oid) = 'p_loan_id uuid, p_payment_date date';

  if function_definition is not null then
    drop function public.settle_civil_loan_residual(uuid, date);
    function_definition := regexp_replace(
      function_definition,
      '\(p_loan_id uuid, p_payment_date date DEFAULT [A-Za-z0-9_.]+\(\)\)',
      '(p_loan_id uuid)'
    );
    function_definition := replace(function_definition, 'p_payment_date', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'public.get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'get_business_date()', 'CURRENT_DATE');
    execute function_definition;
  end if;
end;
$$;

drop function if exists public.reconcile_backdated_manual_penalty_totals(date);
drop function if exists public.remove_system_backdated_penalty_accruals(date);
drop function if exists public.save_backdated_month_end_penalty_row(uuid, date, date, numeric, numeric, numeric, text, integer, numeric, date);
drop function if exists public.reset_simulation_derived_state(date);
drop function if exists public.advance_business_days(integer);

drop view if exists public.simulation_state;
drop table if exists public.simulation_job_runs;
drop table if exists public.simulation_settings;

drop index if exists public.idx_loan_applications_disbursement_date;
alter table if exists public.loan_applications drop column if exists disbursement_date;
alter table if exists public.loans drop column if exists is_backdated;

-- Replace remaining function bodies and defaults that used the simulation date.
do $$
declare
  function_row record;
  function_definition text;
begin
  for function_row in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.proname <> 'get_business_date'
      and pg_get_functiondef(p.oid) ilike '%get_business_date%'
  loop
    function_definition := pg_get_functiondef(function_row.oid);
    function_definition := replace(function_definition, 'public.get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'get_business_date()', 'CURRENT_DATE');
    function_definition := replace(function_definition, 'reconcile_loan_from_factual_tables(v_penalty.loan_id, CURRENT_DATE)', 'reconcile_loan_from_factual_tables(v_penalty.loan_id)');
    function_definition := replace(function_definition, 'reconcile_loan_from_factual_tables(v_repayment.loan_id, COALESCE(v_repayment.payment_date, CURRENT_DATE))', 'reconcile_loan_from_factual_tables(v_repayment.loan_id)');
    function_definition := replace(function_definition, 'settle_civil_loan_residual(NEW.id, CURRENT_DATE)', 'settle_civil_loan_residual(NEW.id)');
    execute function_definition;
  end loop;
end;
$$;

create or replace function public.evaluate_loans_daily()
returns table(
  loans_processed integer,
  status_changes integer,
  penalty_accruals integer,
  notices_generated integer,
  threshold_flags integer,
  errors text[]
)
language plpgsql
as $$
declare
  v_result record;
  v_monthly_rows integer := 0;
begin
  if to_regprocedure('public.evaluate_loans_daily_base()') is null then
    raise exception 'evaluate_loans_daily_base() not found';
  end if;

  select * into v_result from public.evaluate_loans_daily_base();
  v_monthly_rows := coalesce(public.accrue_reducing_balance_penalties_monthly(), 0);
  perform public.reconcile_reducing_balance_penalty_totals();

  return query
  select
    coalesce(v_result.loans_processed, 0),
    coalesce(v_result.status_changes, 0),
    greatest(coalesce(v_result.penalty_accruals, 0) + v_monthly_rows, 0),
    coalesce(v_result.notices_generated, 0),
    coalesce(v_result.threshold_flags, 0),
    coalesce(v_result.errors, array[]::text[]);
end;
$$;

drop function if exists public.get_business_date();

revoke all on function public.accrue_reducing_balance_penalties_monthly() from public;
grant all on function public.accrue_reducing_balance_penalties_monthly() to anon, authenticated, service_role;
revoke all on function public.reconcile_loan_from_factual_tables(uuid) from public;
grant all on function public.reconcile_loan_from_factual_tables(uuid) to anon, authenticated, service_role;
revoke all on function public.reconcile_reducing_balance_penalty_totals() from public;
grant all on function public.reconcile_reducing_balance_penalty_totals() to anon, authenticated, service_role;
revoke all on function public.settle_civil_loan_residual(uuid) from public;
grant all on function public.settle_civil_loan_residual(uuid) to anon, authenticated, service_role;
revoke all on function public.evaluate_loans_daily() from public;
grant all on function public.evaluate_loans_daily() to anon, authenticated, service_role;

commit;
