import { beforeEach, describe, expect, it, vi } from 'vitest';
import { afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Actions from '@/pages/Actions';
import {
  fetchAdminActionsQueues,
  type PendingDisbursementActionItem,
  type PendingRepaymentActionItem,
  type SubmittedApplicationActionItem,
  type UnderReviewApplicationActionItem,
} from '@/lib/adminActions';
import { approveApplication, rejectApplication, reviewApplication } from '@/lib/loanApplications';
import { confirmRepayment } from '@/lib/repayments';
import { canAccessRoute } from '@/lib/rbac';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<any>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('@/lib/adminActions', () => ({
  fetchAdminActionsQueues: vi.fn(),
}));

vi.mock('@/lib/loanApplications', () => ({
  approveApplication: vi.fn(),
  rejectApplication: vi.fn(),
  reviewApplication: vi.fn(),
}));

vi.mock('@/lib/repayments', () => ({
  confirmRepayment: vi.fn(),
}));

vi.mock('@/components/AssignReviewerModal', () => ({
  AssignReviewerModal: ({ isOpen, onAssign }: { isOpen: boolean; onAssign: (reviewerId: string) => Promise<void> }) =>
    isOpen ? (
      <button type="button" onClick={() => onAssign('reviewer-1')}>
        assign-reviewer-now
      </button>
    ) : null,
}));

vi.mock('@/components/ConfirmModal', () => ({
  ConfirmModal: ({ isOpen, title, onConfirm }: { isOpen: boolean; title: string; onConfirm: () => Promise<void> }) =>
    isOpen ? (
      <button type="button" onClick={onConfirm}>
        confirm-{title.toLowerCase().replace(/\s+/g, '-')}
      </button>
    ) : null,
}));

function queueFixture() {
  const submittedApplications: SubmittedApplicationActionItem[] = [
    {
      application: {
        id: 'app-submitted-1',
        application_number: 'APP-001',
        amount: 50000,
        submitted_at: '2026-02-20T00:00:00Z',
        client: { first_name: 'Faith', last_name: 'Matikha' } as any,
        product: { name: 'Civil Loan' } as any,
      } as any,
      submitted_at: '2026-02-20T00:00:00Z',
      assigned_reviewer: null,
    },
  ];

  const underReviewApplications: UnderReviewApplicationActionItem[] = [
    {
      application: {
        id: 'app-review-1',
        application_number: 'APP-002',
        amount: 85000,
        reviewed_at: '2026-02-20T00:00:00Z',
        client: { first_name: 'John', last_name: 'Doe' } as any,
        product: { name: 'Business Loan' } as any,
      } as any,
      reviewed_at: '2026-02-20T00:00:00Z',
    },
  ];

  const pendingRepayments: PendingRepaymentActionItem[] = [
    {
      repayment: {
        id: 'rep-1',
        repayment_number: 'REP-001',
        amount: 12000,
        payment_date: '2026-02-20T00:00:00Z',
        payment_method: 'cash',
        loan: {
          loan_number: 'LN-001',
          client: { first_name: 'Alice', last_name: 'Moyo' },
        },
      } as any,
    },
  ];

  const pendingDisbursements: PendingDisbursementActionItem[] = [
    {
      loan: {
        id: 'loan-1',
        loan_number: 'LN-002',
        principal_amount: 100000,
        client: { first_name: 'Banda', last_name: 'Phiri' },
        product: { name: 'Contract Loan' },
      } as any,
      approved_date: '2026-02-19T00:00:00Z',
      days_since_approval: 3,
    },
  ];

  return {
    submittedApplications,
    underReviewApplications,
    pendingRepayments,
    pendingDisbursements,
    summary: {
      submittedApplications: 1,
      underReviewDecisions: 1,
      pendingRepayments: 1,
      pendingDisbursements: 1,
      total: 4,
    },
  };
}

describe('Actions page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAdminActionsQueues).mockResolvedValue({
      data: queueFixture(),
      error: null,
    } as any);

    vi.mocked(approveApplication).mockResolvedValue({ data: {} as any, error: null } as any);
    vi.mocked(rejectApplication).mockResolvedValue({ data: {} as any, error: null } as any);
    vi.mocked(reviewApplication).mockResolvedValue({ data: {} as any, error: null } as any);
    vi.mocked(confirmRepayment).mockResolvedValue({ data: {} as any, error: null } as any);
  });

  afterEach(() => {
    cleanup();
  });

  it('shows queue cards and counts for admin actions', async () => {
    render(<Actions />);

    expect(await screen.findByRole('heading', { name: 'Actions', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Submitted Applications')).toBeInTheDocument();
    expect(screen.getByText('Under Review Decisions')).toBeInTheDocument();
    expect(screen.getByText('Pending Repayments')).toBeInTheDocument();
    expect(screen.getByText('Pending Disbursements')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('approve action calls API and removes row', async () => {
    render(<Actions />);

    expect(await screen.findByText('APP-002')).toBeInTheDocument();

    const decisionSection = screen
      .getByRole('heading', { name: 'Applications - Decision Required' })
      .closest('[class*="rounded-lg"]');
    expect(decisionSection).toBeTruthy();
    fireEvent.click(within(decisionSection as HTMLElement).getByRole('button', { name: 'Approve' }));
    fireEvent.click(screen.getByRole('button', { name: 'confirm-approve-application' }));

    await waitFor(() => {
      expect(approveApplication).toHaveBeenCalledWith('app-review-1');
    });

    await waitFor(() => {
      expect(screen.queryByText('APP-002')).not.toBeInTheDocument();
    });
  });

  it('reject path requires reason before submit', async () => {
    render(<Actions />);

    expect(await screen.findByText('APP-002')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    const rejectReasonInput = screen.getByPlaceholderText('Enter rejection reason');
    const rejectModal = rejectReasonInput.closest('[class*="rounded-lg"]');
    expect(rejectModal).toBeTruthy();

    const rejectButton = within(rejectModal as HTMLElement).getByRole('button', { name: /^Reject$/ });
    expect(rejectButton).toBeDisabled();

    fireEvent.change(rejectReasonInput, {
      target: { value: 'Policy mismatch' },
    });

    expect(rejectButton).not.toBeDisabled();

    fireEvent.click(rejectButton);

    await waitFor(() => {
      expect(rejectApplication).toHaveBeenCalledWith('app-review-1', 'Policy mismatch');
    });
  });

  it('confirm repayment action triggers modal confirmation and API call', async () => {
    render(<Actions />);

    expect(await screen.findByText('REP-001')).toBeInTheDocument();

    const repaymentSection = screen
      .getByRole('heading', { name: 'Repayments - Pending Confirmation' })
      .closest('[class*="rounded-lg"]');
    expect(repaymentSection).toBeTruthy();
    fireEvent.click(within(repaymentSection as HTMLElement).getByRole('button', { name: 'Confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'confirm-confirm-repayment' }));

    await waitFor(() => {
      expect(confirmRepayment).toHaveBeenCalledWith('rep-1');
    });
  });

  it('assign reviewer modal opens and submits selected reviewer', async () => {
    render(<Actions />);

    expect(await screen.findByText('APP-001')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /assign reviewer/i }));
    fireEvent.click(screen.getByRole('button', { name: 'assign-reviewer-now' }));

    await waitFor(() => {
      expect(reviewApplication).toHaveBeenCalledWith('app-submitted-1', 'reviewer-1');
    });
  });

  it('non-admin route check denies actions page via guard function', () => {
    expect(canAccessRoute('credit_officer', '/actions')).toBe(false);
    expect(canAccessRoute('head_of_credit', '/actions')).toBe(false);
    expect(canAccessRoute('admin', '/actions')).toBe(true);
    expect(canAccessRoute('super_admin', '/actions')).toBe(true);
  });
});
