import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchAdminActionsQueues,
  fetchPendingLoanDisbursements,
  fetchPendingRepaymentApprovals,
  fetchSubmittedApplicationsNeedingAssignment,
  fetchUnderReviewApplicationsNeedingDecision,
} from '@/lib/adminActions';
import { supabase } from '@/lib/supabase';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('adminActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps submitted applications with assigned reviewers', async () => {
    const applications = [
      { id: 'app-1', status: 'submitted', submitted_at: '2026-02-20T00:00:00Z' },
    ];

    const applicationChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: applications, error: null }),
    };

    const assignments = [
      { application_id: 'app-1', reviewer_user_id: 'user-1', assigned_at: '2026-02-20T01:00:00Z' },
    ];
    const assignmentChain = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: assignments, error: null }),
    };

    const users = [{ id: 'user-1', name: 'Reviewer' }];
    const usersChain = {
      select: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      is: vi.fn().mockResolvedValue({ data: users, error: null }),
    };

    vi.mocked(supabase.from)
      .mockReturnValueOnce(applicationChain as any)
      .mockReturnValueOnce(assignmentChain as any)
      .mockReturnValueOnce(usersChain as any);

    const result = await fetchSubmittedApplicationsNeedingAssignment();

    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].assigned_reviewer?.id).toBe('user-1');
  });

  it('returns only under_review decision-ready entries', async () => {
    const reviewChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [{ id: 'app-2', status: 'under_review', reviewed: true, reviewed_at: '2026-02-20T00:00:00Z' }],
        error: null,
      }),
    };

    vi.mocked(supabase.from).mockReturnValue(reviewChain as any);

    const result = await fetchUnderReviewApplicationsNeedingDecision();
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].application.status).toBe('under_review');
  });

  it('fetches only pending repayments', async () => {
    const repaymentChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [{ id: 'rep-1', status: 'pending', payment_date: '2026-02-20' }],
        error: null,
      }),
    };

    vi.mocked(supabase.from).mockReturnValue(repaymentChain as any);

    const result = await fetchPendingRepaymentApprovals();
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].repayment.status).toBe('pending');
  });

  it('fetches only pending disbursements', async () => {
    const loanChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({
        data: [{ id: 'loan-1', status: 'pending', approved_date: '2026-02-18T00:00:00Z', created_at: '2026-02-18T00:00:00Z' }],
        error: null,
      }),
    };

    vi.mocked(supabase.from).mockReturnValue(loanChain as any);

    const result = await fetchPendingLoanDisbursements();
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0].loan.status).toBe('pending');
  });

  it('aggregates queue counts in summary', async () => {
    vi.mocked(supabase.from).mockImplementation((table: string) => {
      if (table === 'loan_applications') {
        let status: string | null = null;
        const chain = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockImplementation(function (column: string, value: string) {
            if (column === 'status') status = value;
            return chain;
          }),
          in: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          order: vi.fn().mockImplementation(async () => {
            if (status === 'submitted') {
              return { data: [{ id: 'app-1', status: 'submitted', submitted_at: '2026-02-20T00:00:00Z' }], error: null };
            }
            return { data: [{ id: 'app-2', status: 'under_review', reviewed: true, reviewed_at: '2026-02-20T00:00:00Z' }], error: null };
          }),
        };
        return chain as any;
      }

      if (table === 'review_assignments') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as any;
      }

      if (table === 'users') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockResolvedValue({ data: [], error: null }),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        } as any;
      }

      if (table === 'repayments') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [{ id: 'rep-1', status: 'pending' }], error: null }),
        } as any;
      }

      if (table === 'loans') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          is: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: [{ id: 'loan-1', status: 'pending', approved_date: null, created_at: '2026-02-20T00:00:00Z' }],
            error: null,
          }),
        } as any;
      }

      return {
        select: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
      } as any;
    });

    const result = await fetchAdminActionsQueues();

    expect(result.error).toBeNull();
    expect(result.data?.summary).toEqual({
      submittedApplications: 1,
      underReviewDecisions: 1,
      pendingRepayments: 1,
      pendingDisbursements: 1,
      total: 4,
    });
  });
});
