comment on function public.evaluate_loans_daily() is
  'Daily evaluation wrapper. Runs the base evaluator, recomputes reducing-balance monthly compounded penalties, then reconciles total_outstanding as of the current date.';
