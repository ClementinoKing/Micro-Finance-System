export type EmailTemplateId = 
  | 'payment_reminder'
  | 'payment_overdue'
  | 'loan_update'
  | 'document_request'
  | 'general_notification'
  | 'amortization_statement'
  | 'whatsapp_payment_reminder'
  | 'whatsapp_overdue_notice'
  | 'whatsapp_general_update'
  | 'whatsapp_amortization_statement'
  | 'custom';

export type TemplateChannel = 'email' | 'whatsapp';

export interface EmailTemplate {
  id: EmailTemplateId;
  name: string;
  description: string;
  channel: TemplateChannel;
  subject: string;
  message: string;
  variables: string[]; // Variables that can be replaced in the template
}

export const EMAIL_TEMPLATES: Record<EmailTemplateId, EmailTemplate> = {
  payment_reminder: {
    id: 'payment_reminder',
    name: 'Payment Reminder',
    description: 'Remind client about upcoming payment',
    channel: 'email',
    subject: 'Payment Reminder - Loan {{loan_number}}',
    message: `Dear {{client_name}},

This is a friendly reminder that your payment for loan {{loan_number}} is due on {{due_date}}.

Payment Amount: {{amount_due}}

Please ensure your payment is made on time to avoid any late fees or penalties.

If you have already made this payment, please disregard this message.

Thank you for your prompt attention to this matter.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'loan_number', 'due_date', 'amount_due'],
  },
  payment_overdue: {
    id: 'payment_overdue',
    name: 'Overdue Payment Notice',
    description: 'Notify client about overdue payment',
    channel: 'email',
    subject: 'URGENT: Overdue Payment - Loan {{loan_number}}',
    message: `Dear {{client_name}},

We are writing to inform you that your payment for loan {{loan_number}} is now overdue.

Payment Details:
- Loan Number: {{loan_number}}
- Amount Due: {{amount_due}}
- Due Date: {{due_date}}
- Days Overdue: {{days_overdue}}

We strongly urge you to make this payment immediately to avoid:
- Additional late fees
- Negative impact on your credit history
- Potential collection actions

Please contact us immediately if you are experiencing financial difficulties so we can discuss payment arrangements.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'loan_number', 'amount_due', 'due_date', 'days_overdue'],
  },
  loan_update: {
    id: 'loan_update',
    name: 'Loan Status Update',
    description: 'Update client on loan status changes',
    channel: 'email',
    subject: 'Loan Status Update - {{loan_number}}',
    message: `Dear {{client_name}},

We are writing to inform you about an update regarding your loan {{loan_number}}.

{{update_message}}

If you have any questions or concerns, please do not hesitate to contact us.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'loan_number', 'update_message'],
  },
  document_request: {
    id: 'document_request',
    name: 'Document Request',
    description: 'Request documents from client',
    channel: 'email',
    subject: 'Document Request - {{loan_number}}',
    message: `Dear {{client_name}},

We require the following documents for your loan application/account:

{{document_list}}

Please submit these documents at your earliest convenience. You can:
- Upload them through your client portal
- Email them to us
- Bring them to our office

If you have any questions about what documents are needed, please contact us.

Thank you for your cooperation.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'loan_number', 'document_list'],
  },
  general_notification: {
    id: 'general_notification',
    name: 'General Notification',
    description: 'General notification to client',
    channel: 'email',
    subject: 'Important Notice from Micro-Finance System',
    message: `Dear {{client_name}},

{{notification_message}}

If you have any questions, please feel free to contact us.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'notification_message'],
  },
  amortization_statement: {
    id: 'amortization_statement',
    name: 'Amortization Statement',
    description: 'Send secure amortization statement link by email',
    channel: 'email',
    subject: 'Your Amortization Statement - Loan {{loan_number}}',
    message: `Dear {{client_name}},

Your amortization statement for loan {{loan_number}} is ready.

Please use the secure link below to view your latest amortization summary, full schedule, and download your PDF statement.

{{statement_link}}

This secure link expires on {{expiry_date}}.

Best regards,
Micro-Finance System`,
    variables: ['client_name', 'loan_number', 'statement_link', 'expiry_date'],
  },
  whatsapp_payment_reminder: {
    id: 'whatsapp_payment_reminder',
    name: 'WhatsApp Payment Reminder',
    description: 'WhatsApp reminder for upcoming payment',
    channel: 'whatsapp',
    subject: '',
    message: `Hello {{client_name}}, your payment of {{amount_due}} for loan {{loan_number}} is due on {{due_date}}. Please make payment on time to avoid penalties. Thank you, Micro-Finance System.`,
    variables: ['client_name', 'loan_number', 'due_date', 'amount_due'],
  },
  whatsapp_overdue_notice: {
    id: 'whatsapp_overdue_notice',
    name: 'WhatsApp Overdue Notice',
    description: 'WhatsApp notice for overdue payment',
    channel: 'whatsapp',
    subject: '',
    message: `Hello {{client_name}}, your payment for loan {{loan_number}} is overdue by {{days_overdue}} day(s). Amount due: {{amount_due}} (due {{due_date}}). Please pay as soon as possible or contact us for support.`,
    variables: ['client_name', 'loan_number', 'amount_due', 'due_date', 'days_overdue'],
  },
  whatsapp_general_update: {
    id: 'whatsapp_general_update',
    name: 'WhatsApp General Update',
    description: 'General WhatsApp notification',
    channel: 'whatsapp',
    subject: '',
    message: `Hello {{client_name}}, {{notification_message}} - Micro-Finance System.`,
    variables: ['client_name', 'notification_message'],
  },
  whatsapp_amortization_statement: {
    id: 'whatsapp_amortization_statement',
    name: 'WhatsApp Amortization Statement',
    description: 'Send secure amortization statement link',
    channel: 'whatsapp',
    subject: '',
    message: `Hello {{client_name}}, your amortization statement for loan {{loan_number}} is ready. Use the secure link button to view and download your latest schedule. This link expires on {{expiry_date}}.`,
    variables: ['client_name', 'loan_number', 'expiry_date'],
  },
  custom: {
    id: 'custom',
    name: 'Custom Message',
    description: 'Write your own custom message',
    channel: 'email',
    subject: '',
    message: '',
    variables: [],
  },
};

/**
 * Replace template variables with actual values
 */
export function replaceTemplateVariables(
  template: string,
  variables: Record<string, string>
): string {
  let result = template;
  Object.entries(variables).forEach(([key, value]) => {
    const regex = new RegExp(`{{${key}}}`, 'g');
    result = result.replace(regex, value || '');
  });
  return result;
}

/**
 * Get template by ID
 */
export function getTemplate(templateId: EmailTemplateId): EmailTemplate {
  return EMAIL_TEMPLATES[templateId];
}

/**
 * Get all templates except custom, filtered by channel
 */
export function getAvailableTemplates(channel: TemplateChannel): EmailTemplate[] {
  return Object.values(EMAIL_TEMPLATES).filter(
    (t) => t.id !== 'custom' && t.channel === channel
  );
}
