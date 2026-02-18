interface LoanBalanceLike {
  outstanding_principal?: number | null;
  outstanding_interest?: number | null;
  accrued_penalties?: number | null;
}

const roundTo2 = (value: number): number => Math.round(value * 100) / 100;

export function getLoanOutstandingBreakdown(loan: LoanBalanceLike | null | undefined) {
  const outstandingPrincipal = Math.max(0, Number(loan?.outstanding_principal || 0));
  const outstandingInterest = Math.max(0, Number(loan?.outstanding_interest || 0));
  const outstandingPenalties = Math.max(0, Number(loan?.accrued_penalties || 0));
  const contractualOutstanding = roundTo2(outstandingPrincipal + outstandingInterest);
  const fullCycleOutstanding = roundTo2(contractualOutstanding + outstandingPenalties);

  return {
    outstandingPrincipal,
    outstandingInterest,
    outstandingPenalties,
    contractualOutstanding,
    fullCycleOutstanding,
  };
}

