import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CalendarDays, Download, ShieldCheck, Wallet } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageLoader } from '@/components/ui/PageLoader';
import {
  downloadPublicAmortizationStatementPdf,
  fetchPublicAmortizationStatement,
  type PublicStatementData,
} from '@/lib/amortizationStatements';
import NotFound from './NotFound';

function formatCurrency(value: number): string {
  return `MWK ${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'N/A';
  const date = new Date(value);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function formatPercent(value: number): string {
  const safe = Number(value || 0);
  if (!Number.isFinite(safe)) return '0%';
  return `${safe.toFixed(2).replace(/\.00$/, '')}%`;
}

function addDaysIso(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, toDate: Date): number {
  const from = new Date(`${fromIso}T00:00:00`);
  const diffMs = toDate.getTime() - from.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function getStatusStyle(status: PublicStatementData['schedule'][number]['status']): string {
  if (status === 'paid') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'overdue') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (status === 'partial') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (status === 'skipped') return 'bg-slate-100 text-slate-700 border-slate-200';
  return 'bg-blue-50 text-blue-700 border-blue-200';
}

export default function PublicStatement() {
  const invalidLinkCodes = new Set(['missing_token', 'invalid', 'expired', 'revoked']);
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [statement, setStatement] = useState<PublicStatementData | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!token) {
        setError('Missing statement token');
        setErrorCode('missing_token');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      setErrorCode(null);

      const { data, error: fetchError } = await fetchPublicAmortizationStatement(token);
      if (!active) return;

      if (fetchError || !data?.statement) {
        setError(fetchError?.message || 'Failed to load statement');
        setErrorCode(fetchError?.code || null);
        setStatement(null);
      } else {
        setStatement(data.statement);
        setExpiresAt(data.expires_at);
      }

      setLoading(false);
    };

    load();

    return () => {
      active = false;
    };
  }, [token]);

  const paidInstallments = useMemo(() => {
    if (!statement) return 0;
    return statement.schedule.filter((item) => item.status === 'paid').length;
  }, [statement]);
  const penaltyInfo = useMemo(() => {
    if (!statement) {
      return {
        penalty_rate: 0,
        contractual_due_date: null as string | null,
        grace_period_end: null as string | null,
        accrual_history: [] as Array<{
          accrual_date: string;
          outstanding_balance: number;
          penalty_amount: number;
          days_past_due: number;
        }>,
      };
    }

    return statement.penalty_info || {
      penalty_rate: 0,
      contractual_due_date: null,
      grace_period_end: null,
      accrual_history: [],
    };
  }, [statement]);
  const accruedPenaltiesDisplay = useMemo(() => {
    if (!statement) return 0;
    const historyAccrued = penaltyInfo.accrual_history.reduce(
      (sum, row) => sum + Number(row.penalty_amount || 0),
      0,
    );
    const contractualOutstanding = Math.max(
      0,
      Number(statement.summary.total_amount || 0) - Number(statement.summary.total_paid || 0),
    );
    const derivedAccruedFromOutstanding = Math.max(
      0,
      Number(statement.summary.total_outstanding || 0) - contractualOutstanding,
    );
    return Math.max(
      Number(statement.summary.accrued_penalties || 0),
      Number(statement.summary.penalties_accrued_total || 0),
      historyAccrued,
      derivedAccruedFromOutstanding,
    );
  }, [statement, penaltyInfo]);
  const penaltyRateDisplay = useMemo(() => {
    const explicitRate = Number(penaltyInfo.penalty_rate || 0);
    if (explicitRate > 0) return explicitRate;

    const rowWithBalance = penaltyInfo.accrual_history.find(
      (row) => Number(row.outstanding_balance || 0) > 0 && Number(row.penalty_amount || 0) > 0,
    );
    if (rowWithBalance) {
      const derived = (Number(rowWithBalance.penalty_amount) / Number(rowWithBalance.outstanding_balance)) * 100;
      if (Number.isFinite(derived) && derived > 0) return derived;
    }

    // System default when penalties exist but API doesn't return the configured rate.
    if (accruedPenaltiesDisplay > 0) return 5;
    return 0;
  }, [penaltyInfo, accruedPenaltiesDisplay]);
  const contractualDueDateDisplay = useMemo(() => {
    if (penaltyInfo.contractual_due_date) return penaltyInfo.contractual_due_date;
    if (!statement || statement.schedule.length === 0) return null;
    const sorted = [...statement.schedule].sort((a, b) => a.due_date.localeCompare(b.due_date));
    return sorted[sorted.length - 1]?.due_date || null;
  }, [penaltyInfo.contractual_due_date, statement]);
  const gracePeriodEndDisplay = useMemo(() => {
    if (penaltyInfo.grace_period_end) return penaltyInfo.grace_period_end;
    if (!contractualDueDateDisplay) return null;
    return addDaysIso(contractualDueDateDisplay, 5);
  }, [penaltyInfo.grace_period_end, contractualDueDateDisplay]);
  const accrualHistoryDisplay = useMemo(() => {
    if (penaltyInfo.accrual_history.length > 0) return penaltyInfo.accrual_history;
    if (accruedPenaltiesDisplay <= 0) return [];

    const anchorDate =
      gracePeriodEndDisplay ||
      contractualDueDateDisplay ||
      statement?.summary.next_payment_date ||
      new Date().toISOString().slice(0, 10);

    const estimatedOutstandingBase = Math.max(
      0,
      Number(statement?.summary.total_outstanding || 0) - accruedPenaltiesDisplay,
    );
    return [
      {
        accrual_date: anchorDate,
        outstanding_balance: estimatedOutstandingBase,
        penalty_amount: accruedPenaltiesDisplay,
        days_past_due: Math.max(
          Number(statement?.summary.days_overdue || 0),
          daysBetweenIso(anchorDate, new Date()),
        ),
      },
    ];
  }, [
    penaltyInfo.accrual_history,
    accruedPenaltiesDisplay,
    gracePeriodEndDisplay,
    contractualDueDateDisplay,
    statement,
  ]);

  const handleDownloadPdf = async () => {
    if (!token) return;
    setDownloading(true);
    const { error: downloadError } = await downloadPublicAmortizationStatementPdf(token);
    if (downloadError) {
      setError(downloadError.message);
      setErrorCode(null);
    }
    setDownloading(false);
  };

  if (!loading && error && errorCode && invalidLinkCodes.has(errorCode)) {
    return <NotFound />;
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50">
      <div className="pointer-events-none absolute -left-20 top-0 h-56 w-56 rounded-full bg-cyan-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 top-24 h-64 w-64 rounded-full bg-blue-300/40 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 left-1/3 h-56 w-56 rounded-full bg-emerald-200/30 blur-3xl" />

      <div className="relative mx-auto w-full max-w-6xl px-3 pb-8 pt-4 sm:px-4 sm:pt-6">
        <Card className="border-slate-200/80 bg-white/90 shadow-xl shadow-slate-200/70 backdrop-blur">
          <CardHeader className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Secure Statement Link
                </div>
                <CardTitle className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                  Amortization Statement
                </CardTitle>
                <CardDescription className="text-sm text-slate-600 sm:text-base">
                  Transparent repayment, interest, and penalty breakdown.
                </CardDescription>
              </div>
              <Button
                onClick={handleDownloadPdf}
                disabled={downloading || loading || !!error || !statement}
                className="h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold shadow-md shadow-slate-300 transition hover:bg-slate-800 sm:w-auto"
              >
                <Download className="mr-2 h-4 w-4" />
                {downloading ? 'Preparing PDF...' : 'Download PDF'}
              </Button>
            </div>

            {!loading && statement && (
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-900 via-blue-900 to-slate-900 p-4 text-white sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs uppercase tracking-wide text-blue-100">Client</p>
                  <p className="mt-1 text-base font-semibold">{statement.client_name}</p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wide text-blue-100">Loan Number</p>
                  <p className="mt-1 text-base font-semibold">{statement.loan_number}</p>
                </div>
                <div className="flex items-start gap-2">
                  <CalendarDays className="mt-0.5 h-4 w-4 text-cyan-200" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-blue-100">Next Due</p>
                    <p className="mt-1 text-base font-semibold">{formatDate(statement.summary.next_payment_date)}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Wallet className="mt-0.5 h-4 w-4 text-cyan-200" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-blue-100">Link Expires</p>
                    <p className="mt-1 text-base font-semibold">{formatDate(expiresAt)}</p>
                  </div>
                </div>
              </div>
            )}
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="flex justify-center py-12">
                <PageLoader />
              </div>
            ) : error ? (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                <AlertCircle className="mt-0.5 h-4 w-4" />
                <p>{error}</p>
              </div>
            ) : !statement ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Statement not available.
              </div>
            ) : (
              <div className="space-y-6">
                <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <Card className="border-blue-100 bg-gradient-to-br from-blue-50 to-cyan-50">
                    <CardHeader className="pb-2">
                      <CardDescription>Total Amount</CardDescription>
                      <CardTitle className="text-2xl font-black text-slate-900">{formatCurrency(statement.summary.total_amount)}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card className="border-emerald-100 bg-gradient-to-br from-emerald-50 to-lime-50">
                    <CardHeader className="pb-2">
                      <CardDescription>Total Paid</CardDescription>
                      <CardTitle className="text-2xl font-black text-slate-900">{formatCurrency(statement.summary.total_paid)}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card className="border-slate-200 bg-gradient-to-br from-slate-50 to-slate-100">
                    <CardHeader className="pb-2">
                      <CardDescription>Outstanding</CardDescription>
                      <CardTitle className="text-2xl font-black text-slate-900">{formatCurrency(statement.summary.total_outstanding)}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card className="border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50">
                    <CardHeader className="pb-2">
                      <CardDescription>Accrued Penalties</CardDescription>
                      <CardTitle className="text-2xl font-black text-slate-900">{formatCurrency(accruedPenaltiesDisplay)}</CardTitle>
                    </CardHeader>
                  </Card>
                  <Card className="border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50">
                    <CardHeader className="pb-2">
                      <CardDescription>Paid Installments</CardDescription>
                      <CardTitle className="text-2xl font-black text-slate-900">{paidInstallments}/{statement.schedule.length}</CardTitle>
                    </CardHeader>
                  </Card>
                </section>

                <section>
                  <Card className="overflow-hidden border-orange-100">
                    <CardHeader className="border-b bg-orange-50/70">
                      <CardTitle className="text-xl font-bold text-slate-900">Penalty Information</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-5 p-4 sm:p-6">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <p className="text-sm text-slate-500">Accrued Penalties</p>
                          <p className="text-3xl font-black text-orange-600">{formatCurrency(accruedPenaltiesDisplay)}</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-500">Penalty Rate</p>
                          <p className="text-3xl font-black text-slate-900">{formatPercent(penaltyRateDisplay)}</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-500">Contractual Due Date</p>
                          <p className="text-2xl font-bold text-slate-900">{formatDate(contractualDueDateDisplay)}</p>
                        </div>
                        <div>
                          <p className="text-sm text-slate-500">Grace Period End</p>
                          <p className="text-2xl font-bold text-slate-900">{formatDate(gracePeriodEndDisplay)}</p>
                        </div>
                      </div>

                      <div>
                        <h3 className="mb-3 text-lg font-bold text-slate-900">Penalty Accrual History</h3>
                        {accrualHistoryDisplay.length === 0 ? (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                            No penalty accrual history available.
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Date</TableHead>
                                  <TableHead className="text-right">Outstanding Balance</TableHead>
                                  <TableHead className="text-right">Penalty Amount</TableHead>
                                  <TableHead className="text-right">Days Past Due</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {accrualHistoryDisplay.map((row) => (
                                  <TableRow key={`${row.accrual_date}-${row.days_past_due}`}>
                                    <TableCell>{formatDate(row.accrual_date)}</TableCell>
                                    <TableCell className="text-right">{formatCurrency(row.outstanding_balance)}</TableCell>
                                    <TableCell className="text-right font-semibold text-orange-600">
                                      {formatCurrency(row.penalty_amount)}
                                    </TableCell>
                                    <TableCell className="text-right">{row.days_past_due}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </section>

                <section className="space-y-3 md:hidden">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Repayment Schedule</h2>
                  {statement.schedule.map((row) => (
                    <Card key={`${row.payment_number}-${row.due_date}`} className="overflow-hidden border-slate-200">
                      <CardContent className="space-y-3 p-4">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-semibold text-slate-900">Installment #{row.payment_number}</p>
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${getStatusStyle(row.status)}`}>
                            {row.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">Due {formatDate(row.due_date)}</p>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div><p className="text-slate-500">Principal</p><p className="font-semibold">{formatCurrency(row.principal_amount)}</p></div>
                          <div><p className="text-slate-500">Interest</p><p className="font-semibold">{formatCurrency(row.interest_amount)}</p></div>
                          <div><p className="text-slate-500">Penalty</p><p className="font-semibold text-amber-700">{formatCurrency(row.penalty_amount)}</p></div>
                          <div><p className="text-slate-500">Total</p><p className="font-semibold">{formatCurrency(row.total_amount)}</p></div>
                          <div><p className="text-slate-500">Paid</p><p className="font-semibold">{formatCurrency(row.paid_amount)}</p></div>
                          <div><p className="text-slate-500">Balance</p><p className="font-semibold">{formatCurrency(row.balance_after_payment)}</p></div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </section>

                <Card className="hidden overflow-hidden border-slate-200 md:block">
                  <CardHeader>
                    <CardTitle className="text-lg">Repayment Schedule</CardTitle>
                    <CardDescription>Complete installment breakdown including penalties.</CardDescription>
                  </CardHeader>
                  <CardContent className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>#</TableHead>
                          <TableHead>Due Date</TableHead>
                          <TableHead className="text-right">Principal</TableHead>
                          <TableHead className="text-right">Interest</TableHead>
                          <TableHead className="text-right">Penalty</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead className="text-right">Paid</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Balance</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {statement.schedule.map((row) => (
                          <TableRow key={`${row.payment_number}-${row.due_date}`}>
                            <TableCell>{row.payment_number}</TableCell>
                            <TableCell>{formatDate(row.due_date)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.principal_amount)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.interest_amount)}</TableCell>
                            <TableCell className="text-right font-medium text-amber-700">{formatCurrency(row.penalty_amount)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.total_amount)}</TableCell>
                            <TableCell className="text-right">{formatCurrency(row.paid_amount)}</TableCell>
                            <TableCell>
                              <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${getStatusStyle(row.status)}`}>
                                {row.status}
                              </span>
                            </TableCell>
                            <TableCell className="text-right">{formatCurrency(row.balance_after_payment)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
