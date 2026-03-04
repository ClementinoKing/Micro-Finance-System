import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '@/pages/Dashboard';
import {
  fetchDashboardPortfolioProducts,
  fetchDashboardSnapshot,
  type DashboardSnapshot,
} from '@/lib/dashboard';

const useAuthMock = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock('@/lib/dashboard', async () => {
  const actual = await vi.importActual<any>('@/lib/dashboard');
  return {
    ...actual,
    fetchDashboardSnapshot: vi.fn(),
    fetchDashboardPortfolioProducts: vi.fn(),
  };
});

const adminProfile = {
  id: 'admin-1',
  name: 'Admin User',
  email: 'admin@example.com',
  role: 'admin' as const,
  credit_officer_loan_type: null,
  status: 'active' as const,
};

const creditOfficerProfile = {
  id: 'co-1',
  name: 'Officer User',
  email: 'officer@example.com',
  role: 'credit_officer' as const,
  credit_officer_loan_type: 'business' as const,
  status: 'active' as const,
};

const headOfCreditProfile = {
  id: 'hoc-1',
  name: 'Head User',
  email: 'head@example.com',
  role: 'head_of_credit' as const,
  credit_officer_loan_type: null,
  status: 'active' as const,
};

function emptySnapshot(): DashboardSnapshot {
  return {
    kpis: [],
    agingBuckets: [],
    highRiskLoans: [],
    collectionsSeries: [],
    collectorPerformance: [],
    activityFeed: [],
    alerts: [],
    cashFlow: {
      todaysDisbursements: 0,
      todaysCollections: 0,
      netCashMovementToday: 0,
      monthlyNetProfitEstimate: 0,
    },
  };
}

describe('Dashboard page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
    vi.mocked(fetchDashboardSnapshot).mockResolvedValue({
      data: emptySnapshot(),
      error: null,
    });
    vi.mocked(fetchDashboardPortfolioProducts).mockResolvedValue({
      data: [
        { type: 'business', label: 'Business' },
        { type: 'civil', label: 'Civil' },
      ],
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows portfolio selector for admin and loads full scope by default', async () => {
    useAuthMock.mockReturnValue({
      user: { id: 'auth-1' },
      userProfile: adminProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('Portfolio Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Collector Performance')).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchDashboardSnapshot).toHaveBeenCalledWith(adminProfile, { mode: 'all' });
    });

    expect(fetchDashboardPortfolioProducts).toHaveBeenCalled();
  });

  it('switching to a product portfolio calls scoped snapshot fetch', async () => {
    useAuthMock.mockReturnValue({
      user: { id: 'auth-1' },
      userProfile: adminProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();

    const trigger = await screen.findByLabelText('Portfolio View');
    fireEvent.click(trigger);

    const businessOption = await screen.findByText('Business');
    fireEvent.click(businessOption);

    await waitFor(() => {
      expect(fetchDashboardSnapshot).toHaveBeenLastCalledWith(adminProfile, {
        mode: 'product',
        productType: 'business',
      });
    });

    expect(await screen.findByText('Viewing portfolio: Business')).toBeInTheDocument();
  });

  it('does not show selector for credit officer and keeps standard scope', async () => {
    useAuthMock.mockReturnValue({
      user: { id: 'auth-2' },
      userProfile: creditOfficerProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Portfolio Dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('Collector Performance')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchDashboardSnapshot).toHaveBeenCalledWith(creditOfficerProfile, { mode: 'all' });
    });
    expect(fetchDashboardPortfolioProducts).not.toHaveBeenCalled();
  });

  it('does not show collector performance for head of credit', async () => {
    useAuthMock.mockReturnValue({
      user: { id: 'auth-3' },
      userProfile: headOfCreditProfile,
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Collector Performance')).not.toBeInTheDocument();
  });
});
