import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { X, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';
import { ClientSearchCombobox } from '@/components/ClientSearchCombobox';
import { fetchClients, type Client } from '@/lib/clients';
import { fetchLoans, type Loan } from '@/lib/loans';
import { createClientCommunication } from '@/lib/clientCommunications';
import { toast } from '@/lib/toast';
import { supabase } from '@/lib/supabase';
import {
  createAmortizationStatementLink,
  maskStatementUrlToken,
} from '@/lib/amortizationStatements';
import {
  EMAIL_TEMPLATES,
  getAvailableTemplates,
  getTemplate,
  replaceTemplateVariables,
  type EmailTemplateId,
} from '@/lib/emailTemplates';

interface SendCommunicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function SendCommunicationModal({
  isOpen,
  onClose,
  onSuccess,
}: SendCommunicationModalProps) {
  const [clients, setClients] = useState<Client[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [loadingLoans, setLoadingLoans] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    client_id: '',
    selectedClient: null as Client | null,
    loan_id: '',
    communication_type: 'email' as 'email' | 'whatsapp',
    direction: 'outbound' as 'inbound' | 'outbound',
    template_id: 'custom' as EmailTemplateId,
    recipient_phone: '',
    subject: '',
    message: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selectedLoan, setSelectedLoan] = useState<Loan | null>(null);
  const [nextRepayment, setNextRepayment] = useState<{
    due_date: string;
    total_amount: number;
    days_overdue: number;
  } | null>(null);

  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      return new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(date);
    } catch {
      return '';
    }
  };

  const formatCurrency = (amount: number | null | undefined): string => {
    if (amount === null || amount === undefined) return '';
    return `MWK ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const getPaymentReminderTemplateParams = (): [string, string, string, string] => {
    const clientName = formData.selectedClient
      ? `${formData.selectedClient.first_name} ${formData.selectedClient.last_name}`.trim()
      : '';
    const loanNumber = selectedLoan?.loan_number || '';
    const amountDue = nextRepayment
      ? formatCurrency(nextRepayment.total_amount)
      : selectedLoan?.monthly_payment
      ? formatCurrency(selectedLoan.monthly_payment)
      : '';
    const dueDate = nextRepayment
      ? formatDate(nextRepayment.due_date)
      : selectedLoan?.next_payment_date
      ? formatDate(selectedLoan.next_payment_date)
      : '';

    return [
      clientName || 'Client',
      amountDue || 'MWK 0',
      loanNumber || 'N/A',
      dueDate || 'N/A',
    ];
  };

  const getAmortizationTemplateParams = (expiryDate?: string): [string, string, string] => {
    const clientName = formData.selectedClient
      ? `${formData.selectedClient.first_name} ${formData.selectedClient.last_name}`.trim()
      : '';
    const loanNumber = selectedLoan?.loan_number || '';
    const expiry = expiryDate
      ? formatDate(expiryDate)
      : 'N/A';

    return [
      clientName || 'Client',
      loanNumber || 'N/A',
      expiry,
    ];
  };

  // Load clients when modal opens
  useEffect(() => {
    if (isOpen) {
      lockBodyScroll();
      loadClients();
    } else {
      unlockBodyScroll();
      // Reset form when closing
      setFormData({
        client_id: '',
        selectedClient: null,
        loan_id: '',
        communication_type: 'email',
        direction: 'outbound',
        template_id: 'custom',
        recipient_phone: '',
        subject: '',
        message: '',
      });
      setErrors({});
      setSelectedLoan(null);
      setNextRepayment(null);
    }

    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  // Load loans when client is selected
  useEffect(() => {
    if (formData.client_id) {
      loadLoansForClient(formData.client_id);
    } else {
      setLoans([]);
      setFormData(prev => ({ ...prev, loan_id: '' }));
      setSelectedLoan(null);
    }
  }, [formData.client_id]);

  // Update selected loan when loan_id changes and fetch next repayment
  useEffect(() => {
    if (formData.loan_id) {
      const loan = loans.find(l => l.id === formData.loan_id);
      setSelectedLoan(loan || null);
      
      // Fetch next repayment schedule
      if (loan) {
        fetchNextRepayment(loan.id);
      } else {
        setNextRepayment(null);
      }
    } else {
      setSelectedLoan(null);
      setNextRepayment(null);
    }
  }, [formData.loan_id, loans]);

  const fetchNextRepayment = async (loanId: string) => {
    try {
      // Fetch the next pending repayment schedule
      const { data, error } = await supabase
        .from('repayment_schedules')
        .select('due_date, total_amount, status')
        .eq('loan_id', loanId)
        .in('status', ['pending', 'overdue'])
        .order('due_date', { ascending: true })
        .limit(1)
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
        console.error('Error fetching repayment schedule:', error);
        setNextRepayment(null);
        return;
      }

      if (data) {
        const dueDate = new Date(data.due_date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        dueDate.setHours(0, 0, 0, 0);
        
        const daysOverdue = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

        setNextRepayment({
          due_date: data.due_date,
          total_amount: data.total_amount,
          days_overdue: daysOverdue,
        });
      } else {
        // Fallback to loan's next_payment_date and monthly_payment
        const loan = loans.find(l => l.id === loanId);
        if (loan?.next_payment_date && loan?.monthly_payment) {
          const dueDate = new Date(loan.next_payment_date);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          dueDate.setHours(0, 0, 0, 0);
          
          const daysOverdue = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

          setNextRepayment({
            due_date: loan.next_payment_date,
            total_amount: loan.monthly_payment,
            days_overdue: daysOverdue,
          });
        } else {
          setNextRepayment(null);
        }
      }
    } catch (err) {
      console.error('Error fetching repayment:', err);
      setNextRepayment(null);
    }
  };

  // Apply template when template is selected
  const handleTemplateChange = (templateId: EmailTemplateId) => {
    const template = getTemplate(templateId);
    
    if (templateId === 'custom') {
      setFormData(prev => ({
        ...prev,
        template_id: templateId,
        subject: prev.subject,
        message: prev.message,
      }));
      return;
    }

    // Build variables object with actual data
    const variables: Record<string, string> = {
      client_name: formData.selectedClient
        ? `${formData.selectedClient.first_name} ${formData.selectedClient.last_name}`
        : '{{client_name}}',
      loan_number: selectedLoan?.loan_number || '{{loan_number}}',
      amount_due: nextRepayment 
        ? formatCurrency(nextRepayment.total_amount)
        : selectedLoan?.monthly_payment 
        ? formatCurrency(selectedLoan.monthly_payment)
        : '{{amount_due}}',
      due_date: nextRepayment
        ? formatDate(nextRepayment.due_date)
        : selectedLoan?.next_payment_date
        ? formatDate(selectedLoan.next_payment_date)
        : '{{due_date}}',
      statement_link: '{{statement_link}}',
      expiry_date: '{{expiry_date}}',
      days_overdue: nextRepayment && nextRepayment.days_overdue > 0
        ? nextRepayment.days_overdue.toString()
        : selectedLoan?.days_overdue && selectedLoan.days_overdue > 0
        ? selectedLoan.days_overdue.toString()
        : '{{days_overdue}}',
      update_message: '{{update_message}}',
      document_list: '{{document_list}}',
      notification_message: '{{notification_message}}',
    };

    const subject = replaceTemplateVariables(template.subject, variables);
    const message = replaceTemplateVariables(template.message, variables);

    setFormData(prev => ({
      ...prev,
      template_id: templateId,
      subject,
      message,
    }));
  };

  // Reapply template when loan or repayment data changes (but only if template is not custom)
  useEffect(() => {
    if (formData.template_id !== 'custom' && formData.template_id && (selectedLoan || nextRepayment || formData.selectedClient)) {
      handleTemplateChange(formData.template_id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLoan?.id, nextRepayment?.due_date, nextRepayment?.total_amount, formData.selectedClient?.id]);

  const loadClients = async () => {
    setLoadingClients(true);
    try {
      const { data, error } = await fetchClients();
      if (error) {
        toast.error('Failed to load clients');
      } else {
        setClients(data || []);
      }
    } catch (err) {
      toast.error('Failed to load clients');
    } finally {
      setLoadingClients(false);
    }
  };

  const loadLoansForClient = async (clientId: string) => {
    setLoadingLoans(true);
    try {
      const { data, error } = await fetchLoans();
      if (error) {
        toast.error('Failed to load loans');
      } else {
        // Filter loans for the selected client
        const clientLoans = (data || []).filter(loan => loan.client_id === clientId);
        setLoans(clientLoans);
      }
    } catch (err) {
      toast.error('Failed to load loans');
    } finally {
      setLoadingLoans(false);
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.client_id) {
      newErrors.client_id = 'Client is required';
    }

    if (!formData.message.trim()) {
      newErrors.message = 'Message is required';
    }

    // Subject is required for email
    if (formData.communication_type === 'email' && !formData.subject.trim()) {
      newErrors.subject = 'Subject is required for email communications';
    }

    if (formData.communication_type === 'whatsapp' && !formData.recipient_phone.trim()) {
      newErrors.recipient_phone = 'WhatsApp number is required';
    }

    if (
      (formData.communication_type === 'whatsapp' || formData.communication_type === 'email') &&
      formData.direction === 'outbound' &&
      (formData.template_id === 'whatsapp_amortization_statement' || formData.template_id === 'amortization_statement') &&
      !formData.loan_id
    ) {
      newErrors.loan_id = 'Loan is required for amortization statement template';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      let messageToStore = formData.message.trim();
      let whatsappOptions:
        | {
            emailMessageOverride?: string;
            whatsappTemplateName?: string;
            whatsappLanguageCode?: string;
            whatsappTemplateBodyParams?: string[];
            whatsappTemplateButtonUrl?: string;
          }
        | undefined;

      if (formData.direction === 'outbound') {
        const isAmortizationTemplate =
          formData.template_id === 'whatsapp_amortization_statement' ||
          formData.template_id === 'amortization_statement';

        if (isAmortizationTemplate) {
          if (!formData.loan_id) {
            toast.error('Loan is required for amortization statement template');
            return;
          }

          const { data: linkData, error: linkError } = await createAmortizationStatementLink(formData.loan_id, 7);
          if (linkError || !linkData) {
            toast.error(linkError?.message || 'Failed to create statement link');
            return;
          }

          const maskedUrl = maskStatementUrlToken(linkData.statement_url);
          const expiryDateLabel = formatDate(linkData.expires_at);
          const messageWithRealLink = messageToStore
            .replace(/{{statement_link}}/g, linkData.statement_url)
            .replace(/{{expiry_date}}/g, expiryDateLabel);
          messageToStore = `${messageToStore
            .replace(/{{statement_link}}/g, maskedUrl)
            .replace(/{{expiry_date}}/g, expiryDateLabel)}\n\nSecure statement link: ${maskedUrl}\nLink expires: ${expiryDateLabel}`;

          if (formData.communication_type === 'whatsapp') {
            let buttonToken = '';
            try {
              const parsedStatementUrl = new URL(linkData.statement_url);
              buttonToken = parsedStatementUrl.searchParams.get('token')?.trim() || '';
            } catch {
              buttonToken = '';
            }

            whatsappOptions = {
              whatsappTemplateName: 'amortization_statement',
              whatsappLanguageCode: 'en',
              whatsappTemplateBodyParams: getAmortizationTemplateParams(linkData.expires_at),
              whatsappTemplateButtonUrl: buttonToken,
            };
          } else {
            whatsappOptions = {
              emailMessageOverride: messageWithRealLink,
            };
          }
        } else if (formData.communication_type === 'whatsapp') {
          whatsappOptions = {
            whatsappTemplateName: 'payment_reminder',
            whatsappLanguageCode: 'en',
            whatsappTemplateBodyParams: getPaymentReminderTemplateParams(),
          };
        }
      }

      const { error } = await createClientCommunication(
        formData.client_id,
        formData.loan_id || null,
        formData.communication_type,
        formData.subject.trim() || null,
        messageToStore,
        formData.direction,
        formData.communication_type === 'whatsapp' ? formData.recipient_phone.trim() : null,
        whatsappOptions
      );

      if (error) {
        toast.error(error.message || 'Failed to send communication');
        return;
      }

      if (
        (formData.communication_type === 'whatsapp' || formData.communication_type === 'email') &&
        (formData.template_id === 'whatsapp_amortization_statement' || formData.template_id === 'amortization_statement') &&
        formData.direction === 'outbound'
      ) {
        toast.success('Amortization statement link sent successfully');
      } else {
        toast.success('Communication sent successfully');
      }
      onSuccess?.();
      onClose();
    } catch (err: any) {
      toast.error(err.message || 'Failed to send communication');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClientSelect = (client: Client | null) => {
    setFormData(prev => ({
      ...prev,
      selectedClient: client,
      client_id: client?.id || '',
      recipient_phone: client?.main_phone || prev.recipient_phone,
      loan_id: '', // Reset loan when client changes
    }));
    setErrors(prev => ({ ...prev, client_id: '' }));
  };

  const showSubject = formData.communication_type === 'email';
  const showTemplateSelector =
    formData.communication_type === 'email' || formData.communication_type === 'whatsapp';

  if (!isOpen) return null;

  const modalContent = (
    <div
      className="fixed top-0 left-0 right-0 bottom-0 w-screen h-screen z-[9999] flex items-start justify-center bg-black/50 p-2 sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <Card className="w-[calc(100vw-1rem)] max-w-2xl max-h-[95dvh] overflow-y-auto sm:max-h-[90vh]">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Send Communication</CardTitle>
              <CardDescription>
                Send a communication to a client
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              disabled={isSubmitting}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel>
                  Client <span className="text-destructive">*</span>
                </FieldLabel>
                <ClientSearchCombobox
                  clients={clients}
                  selectedClient={formData.selectedClient}
                  onSelect={handleClientSelect}
                  placeholder="Select a client"
                  error={!!errors.client_id}
                  disabled={loadingClients || isSubmitting}
                />
                {errors.client_id && (
                  <p className="text-sm text-destructive mt-1">{errors.client_id}</p>
                )}
              </Field>

              <Field>
                <FieldLabel>Loan (Optional)</FieldLabel>
                  <Select
                  value={formData.loan_id || '__none__'}
                  onValueChange={(value) => {
                    const newLoanId = value === '__none__' ? '' : value;
                    setFormData(prev => ({ ...prev, loan_id: newLoanId }));
                    setErrors(prev => ({ ...prev, loan_id: '' }));
                    // Template will be reapplied automatically via useEffect when loan changes
                  }}
                  disabled={!formData.client_id || loadingLoans || isSubmitting}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={formData.client_id ? "Select a loan (optional)" : "Select a client first"} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {loans.map((loan) => (
                      <SelectItem key={loan.id} value={loan.id}>
                        {loan.loan_number} - MWK {loan.principal_amount.toLocaleString()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.loan_id && (
                  <p className="text-sm text-destructive mt-1">{errors.loan_id}</p>
                )}
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-4">
                <Field>
                  <FieldLabel>
                    Communication Type <span className="text-destructive">*</span>
                  </FieldLabel>
                  <Select
                    value={formData.communication_type}
                    onValueChange={(value: 'email' | 'whatsapp') => {
                      setFormData((prev) => ({
                        ...prev,
                        communication_type: value,
                        template_id: 'custom',
                        subject: value === 'email' ? prev.subject : '',
                      }));
                    }}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>
                    Direction <span className="text-destructive">*</span>
                  </FieldLabel>
                  <Select
                    value={formData.direction}
                    onValueChange={(value: 'inbound' | 'outbound') => {
                      setFormData(prev => ({ ...prev, direction: value }));
                    }}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="outbound">Outbound</SelectItem>
                      <SelectItem value="inbound">Inbound</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {showTemplateSelector && (
                <Field>
                  <FieldLabel>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      {formData.communication_type === 'email' ? 'Email Template' : 'WhatsApp Template'}
                    </div>
                  </FieldLabel>
                  <Select
                    value={formData.template_id}
                    onValueChange={(value: EmailTemplateId) => {
                      handleTemplateChange(value);
                      setErrors(prev => ({ ...prev, loan_id: '' }));
                    }}
                    disabled={isSubmitting}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {getAvailableTemplates(formData.communication_type).map((template) => (
                        <SelectItem key={template.id} value={template.id}>
                          <div>
                            <div className="font-medium">{template.name}</div>
                            <div className="text-xs text-muted-foreground">{template.description}</div>
                          </div>
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">
                        <div>
                          <div className="font-medium">Custom Message</div>
                          <div className="text-xs text-muted-foreground">Write your own message</div>
                        </div>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {formData.template_id !== 'custom' && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Template: {EMAIL_TEMPLATES[formData.template_id].name} - You can edit the content below
                    </p>
                  )}
                </Field>
              )}

              {showSubject && (
                <Field>
                  <FieldLabel>
                    Subject {formData.communication_type === 'email' ? <span className="text-destructive">*</span> : ''}
                  </FieldLabel>
                  <Input
                    value={formData.subject}
                    onChange={(e) => {
                      setFormData(prev => ({ ...prev, subject: e.target.value }));
                      setErrors(prev => ({ ...prev, subject: '' }));
                    }}
                    placeholder="Enter subject"
                    disabled={isSubmitting}
                    className={cn(errors.subject && 'border-destructive')}
                  />
                  {errors.subject && (
                    <p className="text-sm text-destructive mt-1">{errors.subject}</p>
                  )}
                </Field>
              )}

              {formData.communication_type === 'whatsapp' && (
                <Field>
                  <FieldLabel>
                    WhatsApp Number <span className="text-destructive">*</span>
                  </FieldLabel>
                  <Input
                    value={formData.recipient_phone}
                    onChange={(e) => {
                      setFormData(prev => ({ ...prev, recipient_phone: e.target.value }));
                      setErrors(prev => ({ ...prev, recipient_phone: '' }));
                    }}
                    placeholder="e.g. 265998385884"
                    disabled={isSubmitting}
                    className={cn(errors.recipient_phone && 'border-destructive')}
                  />
                  {errors.recipient_phone && (
                    <p className="text-sm text-destructive mt-1">{errors.recipient_phone}</p>
                  )}
                </Field>
              )}

              <Field>
                <FieldLabel>
                  Message <span className="text-destructive">*</span>
                </FieldLabel>
                <Textarea
                  value={formData.message}
                  onChange={(e) => {
                    setFormData(prev => ({ ...prev, message: e.target.value }));
                    setErrors(prev => ({ ...prev, message: '' }));
                  }}
                  placeholder="Enter your message"
                  rows={6}
                  disabled={isSubmitting}
                  className={cn(errors.message && 'border-destructive')}
                />
                {errors.message && (
                  <p className="text-sm text-destructive mt-1">{errors.message}</p>
                )}
              </Field>
            </FieldGroup>

            <div className="flex flex-col-reverse gap-2 pt-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="w-full sm:w-auto">
                {isSubmitting ? 'Sending...' : 'Send Communication'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  return createPortal(modalContent, document.body);
}
