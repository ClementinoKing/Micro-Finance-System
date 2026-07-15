import { useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getAccessibleNavItems } from '@/lib/rbac';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  HelpCircle,
  List,
  BookOpen,
  Compass,
  ShieldCheck,
  Workflow,
  LifeBuoy,
  CheckCircle2,
  ArrowRight,
  Mail,
  Phone,
} from 'lucide-react';

type DocSection = {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
};

const sections: DocSection[] = [
  { id: 'overview', title: 'Overview', icon: BookOpen },
  { id: 'quick-start', title: 'Quick Start', icon: Compass },
  { id: 'modules', title: 'Modules And Routes', icon: List },
  { id: 'workflow', title: 'Loan Workflow', icon: Workflow },
  { id: 'access', title: 'Access And Roles', icon: ShieldCheck },
  { id: 'runbooks', title: 'Operational Runbooks', icon: CheckCircle2 },
  { id: 'support', title: 'Support', icon: LifeBuoy },
];

const routeDocs = [
  { path: '/dashboard', area: 'Portfolio snapshot, assignments, pending actions.' },
  { path: '/applications', area: 'Create, submit, review, approve, reject loan applications.' },
  { path: '/my-reviews', area: 'Assigned reviews and underwriting tasks.' },
  { path: '/clients', area: 'Client records, profile, loan/application relationships.' },
  { path: '/loans', area: 'Disbursement lifecycle, active loans, status tracking.' },
  { path: '/repayments', area: 'Payment capture and repayment confirmation flow.' },
  { path: '/collections', area: 'Delinquency, overdue tracking, collections actions.' },
  { path: '/products', area: 'Loan product setup (rate, term, status).' },
  { path: '/documents', area: 'Document generation and export operations.' },
  { path: '/communications', area: 'Inbound/outbound communications with status tracking.' },
  { path: '/accounting', area: 'Financial journal entries and posting review.' },
  { path: '/reconciliation', area: 'Payment matching and reconciliation state management.' },
  { path: '/reports', area: 'Portfolio and operational reporting views.' },
  { path: '/admin', area: 'Users management (create, edit, status, role mapping).' },
  { path: '/roles', area: 'Role definitions and role metadata management.' },
  { path: '/audit-log', area: 'System event traceability and change audit.' },
  { path: '/settings', area: 'Profile, credentials, notification, and theme settings.' },
  { path: '/notifications', area: 'System notifications and updates feed.' },
];

export default function Help() {
  const { userProfile } = useAuth();
  const role = userProfile?.role || 'unassigned';

  const accessibleRoutes = useMemo(() => getAccessibleNavItems(userProfile?.role), [userProfile?.role]);

  const visibleRouteDocs = useMemo(
    () => routeDocs.filter((doc) => accessibleRoutes.includes(doc.path)),
    [accessibleRoutes]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <HelpCircle className="h-8 w-8 text-primary" />
          System Documentation
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Practical reference for the current Micro-Finance System implementation.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Table Of Contents</CardTitle>
              <CardDescription>Jump to a section</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {sections.map((section) => {
                const Icon = section.icon;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  >
                    <Icon className="h-4 w-4" />
                    <span>{section.title}</span>
                  </a>
                );
              })}
            </CardContent>
          </Card>
        </aside>

        <div className="space-y-6">
          <Card id="overview">
            <CardHeader>
              <CardTitle>Overview</CardTitle>
              <CardDescription>What this system currently supports</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Micro-Finance System currently covers the full lending cycle from client onboarding to application review,
                loan management, repayments, collections, communications, accounting, reconciliation, reporting, and
                administration.
              </p>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">Current Role: {role.replace('_', ' ')}</Badge>
                <Badge variant="outline">Theme Default: Light</Badge>
                <Badge variant="outline">Dark Mode: Sidebar Toggle</Badge>
              </div>
            </CardContent>
          </Card>

          <Card id="quick-start">
            <CardHeader>
              <CardTitle>Quick Start</CardTitle>
              <CardDescription>Recommended flow for daily usage</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ol className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <ArrowRight className="h-4 w-4 mt-0.5 text-primary" />
                  <span>Start at <strong>Dashboard</strong> to review pending approvals, alerts, and assignment queues.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ArrowRight className="h-4 w-4 mt-0.5 text-primary" />
                  <span>Use <strong>Applications</strong> for underwriting decisions and status transitions.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ArrowRight className="h-4 w-4 mt-0.5 text-primary" />
                  <span>Move to <strong>Loans</strong>, <strong>Repayments</strong>, and <strong>Collections</strong> for post-approval servicing.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ArrowRight className="h-4 w-4 mt-0.5 text-primary" />
                  <span>For control and governance, use <strong>Users</strong>, <strong>Roles</strong>, and <strong>Audit Log</strong> (admin scope).</span>
                </li>
              </ol>
              <div className="rounded-lg border bg-muted/30 p-4">
                <h4 className="text-sm font-semibold mb-2">Daily Operations Checklist</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Review dashboard alerts and overdue queues before taking new requests.</li>
                  <li>2. Prioritize approvals/rejections in <strong>Applications</strong> to avoid bottlenecks.</li>
                  <li>3. Verify all repayments are confirmed and reflected in loan balances.</li>
                  <li>4. Close the day by checking <strong>Collections</strong>, <strong>Reconciliation</strong>, and <strong>Reports</strong>.</li>
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card id="modules">
            <CardHeader>
              <CardTitle>Modules And Routes</CardTitle>
              <CardDescription>Routes available to your current role</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border divide-y">
                {visibleRouteDocs.map((item) => (
                  <div key={item.path} className="grid grid-cols-1 md:grid-cols-[180px_minmax(0,1fr)] gap-2 px-4 py-3 text-sm">
                    <code className="font-mono text-xs text-primary">{item.path}</code>
                    <p className="text-muted-foreground">{item.area}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card id="workflow">
            <CardHeader>
              <CardTitle>Loan Workflow</CardTitle>
              <CardDescription>Canonical process implemented in the system</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="p-3 rounded-md border bg-muted/30">1. Create application → status `draft`</div>
              <div className="p-3 rounded-md border bg-muted/30">2. Submit application → status `submitted`</div>
              <div className="p-3 rounded-md border bg-muted/30">3. Review assignment and decision → `under_review` then `approved`/`rejected`</div>
              <div className="p-3 rounded-md border bg-muted/30">4. Approved applications progress to loans and disbursement handling</div>
              <div className="p-3 rounded-md border bg-muted/30">5. Active loans move through repayments and, when needed, collections</div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Status Meanings</h4>
                <ul className="space-y-2 text-muted-foreground">
                  <li><strong>draft/submitted:</strong> Application is being prepared or awaiting review.</li>
                  <li><strong>under_review:</strong> Assigned reviewer is assessing documentation and eligibility.</li>
                  <li><strong>approved/rejected:</strong> Decision completed.</li>
                  <li><strong>active/grace_period/penalized/defaulted:</strong> Loan servicing lifecycle states.</li>
                  <li><strong>completed:</strong> Loan obligations are fully settled.</li>
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card id="access">
            <CardHeader>
              <CardTitle>Access And Roles</CardTitle>
              <CardDescription>How permissions are enforced right now</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border p-4 bg-muted/30">
                <p className="text-sm">
                  <strong>Admin / Super Admin</strong>: full access including `/admin`, `/roles`, and `/audit-log`.
                </p>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <p className="text-sm">
                  <strong>Credit Officer</strong>: operational modules without admin-only routes.
                </p>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <p className="text-sm text-muted-foreground">
                  Role-based route filtering is enforced in the RBAC layer and reflected in the sidebar navigation.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card id="runbooks">
            <CardHeader>
              <CardTitle>Operational Runbooks</CardTitle>
              <CardDescription>High-frequency tasks</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Create User With Role</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Open `/admin` and click <strong>Add User</strong>.</li>
                  <li>2. Complete step 1 (identity/status), then step 2 (role/permissions).</li>
                  <li>3. Save on step 2 only.</li>
                </ul>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Configure Roles</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Open `/roles`.</li>
                  <li>2. Create or edit role cards.</li>
                  <li>3. Keep role status active to allow assignment.</li>
                </ul>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Repayment Processing</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Record payment in `/repayments`.</li>
                  <li>2. Confirm posted repayment.</li>
                  <li>3. Validate downstream status in loan detail.</li>
                </ul>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Collections Follow-up</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Open `/collections` and filter by risk/status.</li>
                  <li>2. Use detail page for communication and notice tracking.</li>
                  <li>3. Update resolution status after action is completed.</li>
                </ul>
              </div>
              </div>
              <div className="rounded-lg border p-4 bg-muted/30">
                <h4 className="font-semibold mb-2">Data Quality Rules</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li>1. Keep client names and IDs consistent to avoid duplicate profiles.</li>
                  <li>2. Confirm repayment date/amount before submission to prevent reconciliation noise.</li>
                  <li>3. Do not bypass workflow states; always move records through expected statuses.</li>
                  <li>4. Attach required documents before final approvals where policy requires it.</li>
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card id="support">
            <CardHeader>
              <CardTitle>Support</CardTitle>
              <CardDescription>Contact channels and issue reporting format</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <div className="rounded-lg border p-4 bg-muted/30 space-y-2">
                <p className="text-foreground font-semibold">Paliponse Technologies</p>
                <a href="mailto:hello@paliponse.com" className="flex items-center gap-2 hover:text-primary">
                  <Mail className="h-4 w-4" />
                  <span>hello@paliponse.com</span>
                </a>
                <a href="tel:+2659911457064" className="flex items-center gap-2 hover:text-primary">
                  <Phone className="h-4 w-4" />
                  <span>+2659911457064</span>
                </a>
              </div>
              <p>Provide the following for faster triage:</p>
              <ul className="space-y-2">
                <li className="flex items-start gap-2"><ArrowRight className="h-4 w-4 mt-0.5 text-primary" />Exact page/route (e.g. <code>/admin</code>).</li>
                <li className="flex items-start gap-2"><ArrowRight className="h-4 w-4 mt-0.5 text-primary" />Action you performed and expected result.</li>
                <li className="flex items-start gap-2"><ArrowRight className="h-4 w-4 mt-0.5 text-primary" />Visible error message and browser console excerpt.</li>
                <li className="flex items-start gap-2"><ArrowRight className="h-4 w-4 mt-0.5 text-primary" />User role used during the action.</li>
                <li className="flex items-start gap-2"><ArrowRight className="h-4 w-4 mt-0.5 text-primary" />Time issue occurred and whether it is repeatable.</li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
