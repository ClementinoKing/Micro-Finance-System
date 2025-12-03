# Loan Lifecycle Workflow Implementation

This document outlines the complete implementation of the loan lifecycle workflow system.

## Implementation Status

All lifecycle steps have been implemented with the following files:

### 1. Client Onboarding (`src/lib/documents.ts`)
- ✅ `uploadClientDocument()` - Upload ID and supporting docs (entity_type='client')
- ✅ `uploadApplicationDocument()` - Upload documents for applications
- ✅ `uploadLoanDocument()` - Upload documents for loans
- ✅ `fetchDocuments()` - Fetch documents for any entity
- ✅ `deleteDocument()` - Soft delete documents

### 2. Loan Application (`src/lib/loanApplications.ts`)
- ✅ `submitApplication()` - Enhanced with auto-assignment option
  - Status moves: draft → submitted
  - Optionally auto-assigns to credit officer based on loan type
  - Creates status history entry
- ✅ `reviewApplication()` - Status moves: submitted → under_review
- ✅ `approveApplication()` - Status moves: under_review → approved
- ✅ `rejectApplication()` - Status moves: under_review → rejected
- ✅ `createStatusHistory()` - Tracks all status changes

### 3. Approval & Loan Creation (`src/lib/loans.ts`)
- ✅ `createLoanFromApplication()` - Complete loan creation workflow
  - Generates loan_number
  - Sets all loan fields (principal_amount, interest_rate, term_months, etc.)
  - Calculates dates (maturity_date, next_payment_date)
  - Generates repayment_schedules (via `generateRepaymentSchedules()`)
  - Creates financial_journal entry for disbursement (draft status)

### 4. Repayment Schedule Generation (`src/lib/repaymentSchedules.ts`)
- ✅ `generateRepaymentSchedules()` - Creates one row per payment_number
  - Sets due dates & amounts
  - Calculates principal_amount, interest_amount, total_amount per payment
  - Sets balance_after_payment for each schedule
- ✅ `fetchRepaymentSchedules()` - Fetch schedules for a loan
- ✅ `updateRepaymentSchedule()` - Update schedule status

### 5. Financial Journal System (`src/lib/financialJournal.ts`)
- ✅ `createDisbursementJournal()` - Creates journal for loan disbursement
  - Debit: Cash account
  - Credit: Loan Receivable account
  - Creates financial_journal_entries rows
- ✅ `createRepaymentJournal()` - Creates journal for repayments
  - Credit: Cash account
  - Debit: Loan Receivable (principal)
  - Debit: Interest Income (interest)
- ✅ `postJournal()` - Posts journal (draft → posted)
- ✅ `fetchJournals()` - Fetch journals for an entity
- ✅ `fetchJournalEntries()` - Fetch journal entries

### 6. Disbursement (`src/lib/loans.ts`)
- ✅ `disburseLoan()` - Complete disbursement workflow
  - Records disbursement method (bank_transfer/mobile_money/cash/cheque)
  - Posts financial_journal (changes from draft to posted)
  - Sets loans.disbursement_date
  - Updates status to 'active'
  - Sets disbursed_by_user_id

### 7. Repayments (`src/lib/repayments.ts`)
- ✅ `processRepayment()` - Complete repayment workflow
  - Creates repayments row with payment_method, amounts
  - Updates repayment_schedules (status to 'paid', sets paid_date)
  - Updates loans aggregates:
    - total_paid, principal_paid, interest_paid
    - outstanding_principal, outstanding_interest, total_outstanding
    - payments_made, payments_remaining
    - next_payment_date, last_payment_date
    - days_overdue (resets to 0)
    - status (updates to 'completed' if fully paid)
  - Creates financial_journal with corresponding entries

### 8. Delinquency & Default (`src/lib/loans.ts` & `src/lib/collections.ts`)
- ✅ `updateDelinquencyStatus()` - Updates delinquency tracking
  - Finds overdue repayment_schedules
  - Sets status to 'overdue'
  - Calculates and updates loans.days_overdue
  - Triggers collections workflows
- ✅ `sendDelinquencyNotifications()` - Collections workflows
  - Creates notifications for credit officers
  - Creates client_communications records

### 9. Collections (`src/lib/collections.ts`)
- ✅ `sendDelinquencyNotifications()` - Sends notifications and communications
- ✅ `createClientCommunication()` - Creates communication records
- ✅ `fetchClientCommunications()` - Fetches communication history

### 10. Restructuring & Extensions (`src/lib/loans.ts`)
- ✅ `createExtensionRequest()` - Creates loan_extension_requests
- ✅ `approveExtension()` - Approves extension and regenerates schedules
  - Updates loan_extension_requests status
  - Deletes existing unpaid schedules
  - Regenerates repayment_schedules with new term
  - Updates loan dates and payments_remaining

## Usage Examples

### Complete Lifecycle Flow

```typescript
// 1. Client Onboarding
import { uploadClientDocument } from '@/lib/documents';
await uploadClientDocument(clientId, {
  document_type: 'id',
  name: 'National ID',
  file_path: '/uploads/id.pdf',
  file_name: 'id.pdf',
  file_size: 102400,
  mime_type: 'application/pdf',
});

// 2. Create and Submit Application
import { createLoanApplication, submitApplication } from '@/lib/loanApplications';
const { data: application } = await createLoanApplication(applicationData);
await submitApplication(application.id, true); // Auto-assign reviewer

// 3. Approve Application and Create Loan
import { approveApplication } from '@/lib/loanApplications';
import { createLoanFromApplication } from '@/lib/loans';
await approveApplication(application.id);
const { data: loan } = await createLoanFromApplication(application.id);

// 4. Disburse Loan
import { disburseLoan } from '@/lib/loans';
await disburseLoan(loan.id, 'bank_transfer', 'ACC123', 'REF456');

// 5. Process Repayment
import { processRepayment } from '@/lib/repayments';
await processRepayment({
  loan_id: loan.id,
  schedule_id: scheduleId,
  payment_date: '2024-03-01',
  amount: 25000,
  principal_amount: 20000,
  interest_amount: 5000,
  payment_method: 'bank_transfer',
  reference_number: 'TXN789',
});

// 6. Update Delinquency (run daily)
import { updateDelinquencyStatus } from '@/lib/loans';
await updateDelinquencyStatus();

// 7. Request Extension
import { createExtensionRequest, approveExtension } from '@/lib/loans';
const { data: request } = await createExtensionRequest(
  loan.id,
  30, // new term
  'Client requested extension due to financial hardship'
);
await approveExtension(request.id);
```

## Database Tables Used

All functions interact with the following database tables:
- `clients` - Client records
- `documents` - Document storage (entity_type='client'/'application'/'loan')
- `loan_applications` - Application records
- `loan_application_status_history` - Status change tracking
- `loans` - Loan records
- `repayment_schedules` - Payment schedule rows
- `repayments` - Repayment records
- `financial_journal` - Journal entries
- `financial_journal_entries` - Journal entry details
- `notifications` - System notifications
- `client_communications` - Communication records
- `loan_extension_requests` - Extension requests
- `loan_restructurings` - Restructuring records (schema ready)

## Notes

- All functions include proper error handling
- User authentication is checked in all write operations
- Status history is automatically tracked
- Financial journals are created for all monetary transactions
- Loan aggregates are automatically updated on repayments
- Delinquency tracking should be run daily (cron job recommended)
- All dates are stored in ISO format (YYYY-MM-DD)

## Next Steps

Consider implementing:
1. UI components for each lifecycle step
2. Scheduled job for `updateDelinquencyStatus()`
3. Payment provider integration for `payment_provider_events`
4. Payment reconciliation logic for `payment_reconciliation`
5. Loan restructuring UI and workflows

