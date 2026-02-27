import { supabase } from './supabase';
import { renderEmailTemplate } from '../emails/utils';
import {
  WelcomeEmail,
  LoanApprovalEmail,
  PaymentReminderEmail,
  ReviewAssignmentEmail,
  DisbursementNotificationEmail,
} from '../emails/templates';
import { CommunicationEmail } from '../emails/templates/CommunicationEmail';

const BASE_URL = (import.meta.env.VITE_APP_URL || 'https://app.platinumfinancelimited.com').replace(/\/$/, '');

interface SendEmailOptions {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  html: string;
  communicationId?: string;
}

async function sendEmailViaEdgeFunction(options: SendEmailOptions) {
  const { data, error } = await supabase.functions.invoke('send-communication', {
    body: {
      communication_type: 'email',
      recipient_email: options.recipientEmail,
      recipient_name: options.recipientName,
      subject: options.subject,
      message: options.subject, // Fallback plain text
      html: options.html,
      communication_id: options.communicationId,
    },
  });

  if (!error && (data as any)?.skipped) {
    return {
      data: null,
      error: {
        message:
          (data as any)?.error ||
          (data as any)?.message ||
          'Email sending is disabled by server configuration.',
      },
    };
  }

  return { data, error };
}

export async function sendWelcomeEmail(
  recipientEmail: string,
  recipientName: string
) {
  const html = await renderEmailTemplate(WelcomeEmail, {
    recipientName,
    recipientEmail,
    loginUrl: `${BASE_URL}/`,
  });

  return sendEmailViaEdgeFunction({
    recipientEmail,
    recipientName,
    subject: 'Welcome to Platinum Finance',
    html,
  });
}

export async function sendLoanApprovalEmail(
  recipientEmail: string,
  recipientName: string,
  loanNumber: string,
  loanAmount: string,
  loanType: string,
  loanId?: string
) {
  const html = await renderEmailTemplate(LoanApprovalEmail, {
    recipientName,
    loanNumber,
    loanAmount,
    loanType,
    viewLoanUrl: loanId ? `${BASE_URL}/loans/${loanId}` : undefined,
  });

  return sendEmailViaEdgeFunction({
    recipientEmail,
    recipientName,
    subject: `Loan Application Approved - ${loanNumber}`,
    html,
  });
}

export async function sendPaymentReminderEmail(
  recipientEmail: string,
  recipientName: string,
  loanNumber: string,
  amountDue: string,
  dueDate: string,
  daysOverdue?: number,
  loanId?: string
) {
  const html = await renderEmailTemplate(PaymentReminderEmail, {
    recipientName,
    loanNumber,
    amountDue,
    dueDate,
    daysOverdue,
    paymentUrl: loanId ? `${BASE_URL}/loans/${loanId}` : undefined,
  });

  const subject = daysOverdue && daysOverdue > 0
    ? `Overdue Payment Reminder - ${loanNumber}`
    : `Payment Reminder - ${loanNumber}`;

  return sendEmailViaEdgeFunction({
    recipientEmail,
    recipientName,
    subject,
    html,
  });
}

export async function sendReviewAssignmentEmail(
  reviewerEmail: string,
  reviewerName: string,
  applicationNumber: string,
  clientName: string,
  loanAmount: string,
  applicationId?: string
) {
  const html = await renderEmailTemplate(ReviewAssignmentEmail, {
    reviewerName,
    applicationNumber,
    clientName,
    loanAmount,
    reviewUrl: applicationId ? `${BASE_URL}/applications/${applicationId}` : undefined,
  });

  return sendEmailViaEdgeFunction({
    recipientEmail: reviewerEmail,
    recipientName: reviewerName,
    subject: `New Application Assigned for Review - ${applicationNumber}`,
    html,
  });
}

export async function sendDisbursementNotificationEmail(
  recipientEmail: string,
  recipientName: string,
  loanNumber: string,
  disbursementAmount: string,
  disbursementDate: string,
  loanId?: string
) {
  const html = await renderEmailTemplate(DisbursementNotificationEmail, {
    recipientName,
    loanNumber,
    disbursementAmount,
    disbursementDate,
    viewLoanUrl: loanId ? `${BASE_URL}/loans/${loanId}` : undefined,
  });

  return sendEmailViaEdgeFunction({
    recipientEmail,
    recipientName,
    subject: `Loan Disbursed - ${loanNumber}`,
    html,
  });
}

export async function sendCommunicationEmail(
  recipientEmail: string,
  recipientName: string,
  subject: string,
  message: string,
  loanNumber?: string,
  loanId?: string,
  communicationId?: string
) {
  const html = await renderEmailTemplate(CommunicationEmail, {
    recipientName,
    subject,
    message,
    loanNumber,
    loanId,
  });

  return sendEmailViaEdgeFunction({
    recipientEmail,
    recipientName,
    subject,
    html,
    communicationId,
  });
}
