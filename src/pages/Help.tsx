import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  HelpCircle,
  BookOpen,
  Users,
  Shield,
  MessageSquare,
  LayoutDashboard,
  FileText,
  UserCog,
  History,
  CreditCard,
  Receipt,
  Package,
  FolderKanban,
  BookOpen as BookIcon,
  RefreshCw,
  FileBarChart,
  File,
  DollarSign,
  Settings,
  CheckCircle,
  ArrowRight,
  Mail,
  Phone,
  Info,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

export default function Help() {
  const { userProfile } = useAuth();

  const features = [
    {
      icon: LayoutDashboard,
      title: 'Dashboard',
      description: 'View key performance indicators, charts, recent activities, and alerts.',
      path: '/dashboard',
    },
    {
      icon: FileText,
      title: 'Applications',
      description: 'Manage loan applications, track status, assign reviewers, and process submissions.',
      path: '/applications',
    },
    {
      icon: Users,
      title: 'Clients',
      description: 'View and manage client information, contact details, and loan history.',
      path: '/clients',
    },
    {
      icon: CreditCard,
      title: 'Loans',
      description: 'Track active loans, disbursements, and loan portfolio details.',
      path: '/loans',
    },
    {
      icon: Receipt,
      title: 'Repayments',
      description: 'Monitor repayment schedules, track payments, and manage collections.',
      path: '/repayments',
    },
    {
      icon: Package,
      title: 'Products',
      description: 'Manage loan products, interest rates, terms, and product configurations.',
      path: '/products',
    },
    {
      icon: UserCog,
      title: 'Users & Roles',
      description: 'Manage system users, assign roles, and configure permissions (Admin only).',
      path: '/admin',
      adminOnly: true,
    },
    {
      icon: History,
      title: 'Audit Log',
      description: 'View system activity logs and track changes (Admin only).',
      path: '/audit-log',
      adminOnly: true,
    },
  ];

  const roles = [
    {
      name: 'Admin',
      description: 'Full system access with all administrative privileges.',
      permissions: [
        'Access all features and modules',
        'Manage users and roles',
        'View audit logs',
        'Configure system settings',
        'Generate all reports',
        'Manage loan products',
      ],
      icon: Shield,
      color: 'text-red-600',
    },
    {
      name: 'Credit Officer',
      description: 'Access to loan processing, review, and management features.',
      permissions: [
        'Review and approve loan applications',
        'Manage loans and disbursements',
        'View client information',
        'Track repayments',
        'Generate reports',
        'Access accounting and reconciliation',
      ],
      icon: CheckCircle,
      color: 'text-blue-600',
    },
    {
      name: 'Agent',
      description: 'Limited access for field operations and client management.',
      permissions: [
        'Create and submit loan applications',
        'View assigned clients',
        'Access basic loan information',
        'View documents',
        'Limited dashboard access',
      ],
      icon: Users,
      color: 'text-green-600',
    },
  ];

  const commonTasks = [
    {
      title: 'Creating a Loan Application',
      steps: [
        'Navigate to the Applications page',
        'Click the "Create Application" button',
        'Fill in client and loan details',
        'Select the loan product',
        'Review and submit the application',
      ],
    },
    {
      title: 'Reviewing an Application',
      steps: [
        'Go to Applications page',
        'Filter by status (e.g., "Under Review")',
        'Click on an application to view details',
        'Review client information and documents',
        'Approve or reject the application',
      ],
    },
    {
      title: 'Managing Users (Admin)',
      steps: [
        'Navigate to Users & Roles page',
        'Click "Add User" to create a new user',
        'Fill in user details and assign a role',
        'Set loan type restrictions if applicable',
        'Save the user account',
      ],
    },
    {
      title: 'Viewing Audit Logs (Admin)',
      steps: [
        'Go to Audit Log page',
        'Use filters to search for specific activities',
        'View detailed logs of system changes',
        'Export logs if needed',
      ],
    },
  ];

  const faqs = [
    {
      question: 'How do I reset my password?',
      answer: 'If you forgot your password, click on "Forgot Password" on the login page. You will receive an email with instructions to reset your password.',
    },
    {
      question: 'Why can\'t I see certain features?',
      answer: 'Your access to features depends on your role. Agents have limited access, while Credit Officers and Admins have broader permissions. Contact your administrator if you need additional access.',
    },
    {
      question: 'How do I export data?',
      answer: 'Many pages have an "Export CSV" button that allows you to download data in CSV format. Look for the export button in the actions bar or table header.',
    },
    {
      question: 'Can I change my role?',
      answer: 'No, only system administrators can change user roles. Contact your administrator if you need a role change.',
    },
    {
      question: 'How do I filter applications?',
      answer: 'Use the filters section on the Applications page. You can filter by status, product, agent, or search by application number, client name, or email.',
    },
    {
      question: 'What should I do if I see an error?',
      answer: 'Take a screenshot of the error message and contact your system administrator or IT support team. Include details about what you were doing when the error occurred.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight flex items-center gap-2">
          <HelpCircle className="h-8 w-8 text-primary" />
          Help & Support
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Get help with using the Platinum Finance system
        </p>
      </div>

      {/* Welcome/Overview Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Info className="h-5 w-5 text-primary" />
            Welcome to Platinum Finance
          </CardTitle>
          <CardDescription>
            Your comprehensive microfinance management system
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-4">
            Platinum Finance is a powerful system designed to help you manage your microfinance
            operations efficiently. This help guide will walk you through the key features and
            how to use them effectively.
          </p>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">Your current role:</span>
            <span className="font-medium">
              {userProfile?.role
                ? userProfile.role === 'admin'
                  ? 'Administrator'
                  : userProfile.role === 'credit_officer'
                  ? 'Credit Officer'
                  : 'Agent'
                : 'Not assigned'}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Getting Started Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" />
            Getting Started
          </CardTitle>
          <CardDescription>Quick start guide for new users</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold">
                1
              </div>
              <div>
                <h4 className="font-semibold mb-1">Navigate the System</h4>
                <p className="text-sm text-muted-foreground">
                  Use the sidebar menu on the left to access different sections. The menu can be
                  collapsed or expanded using the toggle button.
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold">
                2
              </div>
              <div>
                <h4 className="font-semibold mb-1">Understand Your Role</h4>
                <p className="text-sm text-muted-foreground">
                  Your role determines which features you can access. Check the Role Permissions
                  section below to see what you can do.
                </p>
              </div>
            </div>
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold">
                3
              </div>
              <div>
                <h4 className="font-semibold mb-1">Explore Features</h4>
                <p className="text-sm text-muted-foreground">
                  Start with the Dashboard to get an overview, then explore other sections based
                  on your role and responsibilities.
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Features Guide Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LayoutDashboard className="h-5 w-5 text-primary" />
            Features Guide
          </CardTitle>
          <CardDescription>Overview of main system features</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {features
              .filter(
                (feature) =>
                  !feature.adminOnly || userProfile?.role === 'admin'
              )
              .map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.path}
                    className="flex gap-3 p-4 rounded-lg border border-border bg-muted/30 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex-shrink-0">
                      <Icon className="h-6 w-6 text-primary" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-semibold mb-1">{feature.title}</h4>
                      <p className="text-sm text-muted-foreground">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                );
              })}
          </div>
        </CardContent>
      </Card>

      {/* Role Permissions Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            Role Permissions
          </CardTitle>
          <CardDescription>
            Understanding user roles and their permissions
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            {roles.map((role) => {
              const Icon = role.icon;
              return (
                <div
                  key={role.name}
                  className="p-4 rounded-lg border border-border bg-muted/30"
                >
                  <div className="flex items-center gap-2 mb-3">
                    <Icon className={`h-5 w-5 ${role.color}`} />
                    <h4 className="font-semibold">{role.name}</h4>
                  </div>
                  <p className="text-sm text-muted-foreground mb-3">
                    {role.description}
                  </p>
                  <ul className="space-y-2">
                    {role.permissions.map((permission, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <CheckCircle className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                        <span className="text-muted-foreground">{permission}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Common Tasks Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookIcon className="h-5 w-5 text-primary" />
            Common Tasks
          </CardTitle>
          <CardDescription>Step-by-step guides for frequent operations</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            {commonTasks.map((task, taskIndex) => (
              <div
                key={taskIndex}
                className="p-4 rounded-lg border border-border bg-muted/30"
              >
                <h4 className="font-semibold mb-3 flex items-center gap-2">
                  <ArrowRight className="h-4 w-4 text-primary" />
                  {task.title}
                </h4>
                <ol className="space-y-2">
                  {task.steps.map((step, stepIndex) => (
                    <li key={stepIndex} className="flex gap-2 text-sm">
                      <span className="flex-shrink-0 w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center">
                        {stepIndex + 1}
                      </span>
                      <span className="text-muted-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* FAQs Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            Frequently Asked Questions
          </CardTitle>
          <CardDescription>Common questions and answers</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {faqs.map((faq, index) => (
              <div
                key={index}
                className="p-4 rounded-lg border border-border bg-muted/30"
              >
                <h4 className="font-semibold mb-2 flex items-start gap-2">
                  <HelpCircle className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
                  {faq.question}
                </h4>
                <p className="text-sm text-muted-foreground ml-6">{faq.answer}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Support Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-primary" />
            Need More Help?
          </CardTitle>
          <CardDescription>Contact support for additional assistance</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              If you need additional help or encounter any issues, please contact your system
              administrator or IT support team.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex items-start gap-3 p-4 rounded-lg border border-border bg-muted/30">
                <Mail className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <h4 className="font-semibold mb-1">Email Support</h4>
                  <p className="text-sm text-muted-foreground">
                    Contact your administrator or IT support team via email for technical
                    assistance.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-4 rounded-lg border border-border bg-muted/30">
                <Phone className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <h4 className="font-semibold mb-1">Phone Support</h4>
                  <p className="text-sm text-muted-foreground">
                    Reach out to your organization's support hotline for urgent issues or
                    questions.
                  </p>
                </div>
              </div>
            </div>
            <div className="p-4 rounded-lg bg-primary/5 border border-primary/20">
              <p className="text-sm">
                <strong>Tip:</strong> When reporting an issue, please include:
              </p>
              <ul className="list-disc list-inside mt-2 text-sm text-muted-foreground space-y-1">
                <li>What you were trying to do</li>
                <li>What happened (or what didn't happen)</li>
                <li>Any error messages you saw</li>
                <li>Screenshots if possible</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

