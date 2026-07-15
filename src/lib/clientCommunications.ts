import { getCurrentUserNetworkAware, supabase } from './supabase';
import { sendCommunicationEmail } from './emailService';

function normalizeErrorValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (!value) return null;

  if (typeof value === 'object') {
    const maybeObj = value as Record<string, unknown>;
    if (typeof maybeObj.message === 'string') return maybeObj.message;
    if (typeof maybeObj.error === 'string') return maybeObj.error;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  return String(value);
}

async function extractFunctionErrorMessage(err: any, fallback: string): Promise<string> {
  let detailedMessage = normalizeErrorValue(err?.message) || fallback;
  try {
    const context = err?.context;
    if (context && typeof context.json === 'function') {
      const payload = await context.json();
      detailedMessage =
        normalizeErrorValue(payload?.error) ||
        normalizeErrorValue(payload?.message) ||
        detailedMessage;
    } else if (context && typeof context.text === 'function') {
      const errorText = await context.text();
      if (errorText) detailedMessage = errorText;
    }
  } catch {
    // Keep fallback message if context parsing fails.
  }
  return detailedMessage;
}

async function invokeSendCommunicationFunction(body: Record<string, unknown>) {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !accessToken) {
    const { data, error } = await supabase.functions.invoke('send-communication', { body });
    return { data, error };
  }

  const response = await fetch(`${supabaseUrl}/functions/v1/send-communication`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(body),
  });

  const responseText = await response.text();
  let responseData: any = null;
  try {
    responseData = responseText ? JSON.parse(responseText) : null;
  } catch {
    responseData = null;
  }

  if (!response.ok) {
    const baseMessage =
      normalizeErrorValue(responseData?.error) ||
      normalizeErrorValue(responseData?.message) ||
      normalizeErrorValue(responseText) ||
      `Edge Function failed with status ${response.status}`;

    const metaError = responseData?.meta_error ? ` meta_error=${JSON.stringify(responseData.meta_error)}` : '';
    const debugPayload = responseData?.debug_payload ? ` debug_payload=${JSON.stringify(responseData.debug_payload)}` : '';
    const statusPart = typeof responseData?.status === 'number' ? ` status=${responseData.status}` : ` status=${response.status}`;
    const normalizedMessage = `${baseMessage}${statusPart}${metaError}${debugPayload}`;

    return {
      data: null,
      error: {
        message: normalizedMessage,
      },
    };
  }

  if (responseData?.skipped) {
    return {
      data: null,
      error: {
        message:
          normalizeErrorValue(responseData?.error) ||
          normalizeErrorValue(responseData?.message) ||
          'Communication sending was skipped by server configuration.',
      },
    };
  }

  return { data: responseData, error: null };
}

export interface ClientCommunication {
  id: string;
  client_id: string;
  loan_id: string | null;
  communication_type: 'email' | 'sms' | 'whatsapp' | 'phone' | 'in_person' | 'letter';
  subject: string | null;
  message: string;
  direction: 'inbound' | 'outbound';
  sent_at: string | null;
  created_by_user_id: string | null;
  created_at: string;
  // Related data (joined)
  client?: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
  } | null;
  loan?: {
    id: string;
    loan_number: string;
  } | null;
  created_by_user?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface ClientCommunicationWithRelations extends ClientCommunication {
  client_name: string;
  loan_number: string | null;
  created_by_user_name: string | null;
}

export interface CreateCommunicationOptions {
  emailMessageOverride?: string;
  whatsappTemplateName?: string;
  whatsappLanguageCode?: string;
  whatsappTemplateBodyParams?: string[];
  whatsappTemplateButtonUrl?: string;
}

/**
 * Fetch all client communications
 */
export async function fetchClientCommunications(): Promise<{
  data: ClientCommunicationWithRelations[] | null;
  error: any;
}> {
  try {
    // Fetch all communications
    const { data: communications, error: communicationsError } = await supabase
      .from('client_communications')
      .select('*')
      .order('created_at', { ascending: false });

    if (communicationsError) {
      return { data: null, error: communicationsError };
    }

    if (!communications || communications.length === 0) {
      return { data: [], error: null };
    }

    // Get unique client IDs, loan IDs, and user IDs
    const clientIds = [...new Set(communications.map(c => c.client_id).filter(Boolean))];
    const loanIds = [...new Set(communications.map(c => c.loan_id).filter(Boolean))] as string[];
    const userIds = [...new Set(communications.map(c => c.created_by_user_id).filter(Boolean))] as string[];

    // Fetch related clients
    let clients: Record<string, any> = {};
    if (clientIds.length > 0) {
      const { data: clientsData, error: clientsError } = await supabase
        .from('clients')
        .select('id, first_name, last_name, email')
        .in('id', clientIds);
      
      if (!clientsError && clientsData) {
        clientsData.forEach(client => {
          clients[client.id] = client;
        });
      }
    }

    // Fetch related loans
    let loans: Record<string, any> = {};
    if (loanIds.length > 0) {
      const { data: loansData, error: loansError } = await supabase
        .from('loans')
        .select('id, loan_number')
        .in('id', loanIds);
      
      if (!loansError && loansData) {
        loansData.forEach(loan => {
          loans[loan.id] = loan;
        });
      }
    }

    // Fetch related users
    let users: Record<string, any> = {};
    if (userIds.length > 0) {
      const { data: usersData, error: usersError } = await supabase
        .from('users')
        .select('id, name, email')
        .in('id', userIds);
      
      if (!usersError && usersData) {
        usersData.forEach(user => {
          users[user.id] = user;
        });
      }
    }

    // Combine the data
    const enrichedData: ClientCommunicationWithRelations[] = communications.map(comm => {
      const client = clients[comm.client_id];
      const loan = comm.loan_id ? loans[comm.loan_id] : null;
      const user = comm.created_by_user_id ? users[comm.created_by_user_id] : null;

      return {
        ...comm,
        client: client || null,
        loan: loan || null,
        created_by_user: user || null,
        client_name: client ? `${client.first_name} ${client.last_name}`.trim() : 'Unknown Client',
        loan_number: loan ? loan.loan_number : null,
        created_by_user_name: user ? user.name : null,
      };
    });

    return { data: enrichedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Fetch client communications filtered by client ID
 */
export async function fetchClientCommunicationsByClient(
  clientId: string,
  loanId?: string | null
): Promise<{
  data: ClientCommunicationWithRelations[] | null;
  error: any;
}> {
  try {
    let query = supabase
      .from('client_communications')
      .select('*')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false });

    if (loanId) {
      query = query.eq('loan_id', loanId);
    }

    const { data: communications, error: communicationsError } = await query;

    if (communicationsError) {
      return { data: null, error: communicationsError };
    }

    if (!communications || communications.length === 0) {
      return { data: [], error: null };
    }

    // Get unique client IDs, loan IDs, and user IDs
    const clientIds = [...new Set(communications.map(c => c.client_id).filter(Boolean))];
    const loanIds = [...new Set(communications.map(c => c.loan_id).filter(Boolean))] as string[];
    const userIds = [...new Set(communications.map(c => c.created_by_user_id).filter(Boolean))] as string[];

    // Fetch related clients
    let clients: Record<string, any> = {};
    if (clientIds.length > 0) {
      const { data: clientsData } = await supabase
        .from('clients')
        .select('id, first_name, last_name, email')
        .in('id', clientIds);
      
      if (clientsData) {
        clientsData.forEach(client => {
          clients[client.id] = client;
        });
      }
    }

    // Fetch related loans
    let loans: Record<string, any> = {};
    if (loanIds.length > 0) {
      const { data: loansData } = await supabase
        .from('loans')
        .select('id, loan_number')
        .in('id', loanIds);
      
      if (loansData) {
        loansData.forEach(loan => {
          loans[loan.id] = loan;
        });
      }
    }

    // Fetch related users
    let users: Record<string, any> = {};
    if (userIds.length > 0) {
      const { data: usersData } = await supabase
        .from('users')
        .select('id, name, email')
        .in('id', userIds);
      
      if (usersData) {
        usersData.forEach(user => {
          users[user.id] = user;
        });
      }
    }

    // Combine the data
    const enrichedData: ClientCommunicationWithRelations[] = communications.map(comm => {
      const client = clients[comm.client_id];
      const loan = comm.loan_id ? loans[comm.loan_id] : null;
      const user = comm.created_by_user_id ? users[comm.created_by_user_id] : null;

      return {
        ...comm,
        client: client || null,
        loan: loan || null,
        created_by_user: user || null,
        client_name: client ? `${client.first_name} ${client.last_name}`.trim() : 'Unknown Client',
        loan_number: loan ? loan.loan_number : null,
        created_by_user_name: user ? user.name : null,
      };
    });

    return { data: enrichedData, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Create a client communication record
 */
export async function createClientCommunication(
  clientId: string,
  loanId: string | null,
  communicationType: 'email' | 'sms' | 'whatsapp' | 'phone' | 'in_person' | 'letter',
  subject: string | null,
  message: string,
  direction: 'inbound' | 'outbound',
  recipientPhoneOverride?: string | null,
  options?: CreateCommunicationOptions
): Promise<{ data: ClientCommunication | null; error: any }> {
  try {
    const { user, error: userError } = await getCurrentUserNetworkAware();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

    const autoSendTypes = ['email', 'sms', 'whatsapp'] as const;
    const shouldAutoSend = direction === 'outbound' && autoSendTypes.includes(communicationType as typeof autoSendTypes[number]);

    // First, create the communication record
    const { data, error } = await supabase
      .from('client_communications')
      .insert({
        client_id: clientId,
        loan_id: loanId,
        communication_type: communicationType,
        subject,
        message,
        direction,
        sent_at: shouldAutoSend ? null : (direction === 'outbound' ? new Date().toISOString() : null),
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      if (
        communicationType === 'whatsapp' &&
        typeof error?.message === 'string' &&
        (error.message.toLowerCase().includes('communication_type') ||
          error.message.toLowerCase().includes('enum'))
      ) {
        return {
          data: null,
          error: {
            ...error,
            message:
              'WhatsApp is not enabled in the database yet. Apply the latest Supabase migration to allow communication_type = whatsapp.',
          },
        };
      }
      return { data: null, error };
    }

    // If it's an outbound email, SMS, or WhatsApp communication, try to send it via Edge Function
    if (shouldAutoSend) {
      try {
        // Fetch client email/phone for sending
        const { data: clientData } = await supabase
          .from('clients')
          .select('email, main_phone, first_name, last_name')
          .eq('id', clientId)
          .single();

        if (clientData) {
          const recipientName = `${clientData.first_name} ${clientData.last_name}`;
          
          if (communicationType === 'email' && clientData.email) {
            // Use React Email template for email communications
            try {
              // Fetch loan number if loan_id is provided
              let loanNumber: string | undefined;
              if (loanId) {
                const { data: loanData } = await supabase
                  .from('loans')
                  .select('loan_number')
                  .eq('id', loanId)
                  .single();
                loanNumber = loanData?.loan_number;
              }

              const { error: emailError } = await sendCommunicationEmail(
                clientData.email,
                recipientName,
                subject || 'Message from Micro-Finance System',
                options?.emailMessageOverride || message,
                loanNumber ?? undefined,
                loanId ?? undefined,
                data.id
              );

              if (emailError) {
                const detailedMessage = await extractFunctionErrorMessage(
                  emailError,
                  'Failed to send email'
                );
                console.error('Failed to send email:', emailError);
                return {
                  data: null,
                  error: {
                    message: detailedMessage,
                  },
                };
              }
            } catch (emailErr) {
              console.error('Error sending email:', emailErr);
              const detailedMessage = await extractFunctionErrorMessage(
                emailErr,
                'Error sending email'
              );
              return {
                data: null,
                error: {
                  message: detailedMessage,
                },
              };
            }
          } else if (communicationType === 'sms' || communicationType === 'whatsapp') {
            const recipientPhone = recipientPhoneOverride?.trim() || clientData.main_phone;
            if (!recipientPhone) {
              return {
                data: null,
                error: {
                  message: `Recipient phone is required for ${communicationType} communications.`,
                },
              };
            }

            // For SMS and WhatsApp, use the edge function directly
            try {
              const { error: sendError } = await invokeSendCommunicationFunction({
                communication_id: data.id,
                communication_type: communicationType,
                recipient_phone: recipientPhone,
                recipient_name: recipientName,
                subject,
                message,
                loan_id: loanId,
                whatsapp_template_name:
                  communicationType === 'whatsapp'
                    ? options?.whatsappTemplateName || 'payment_reminder'
                    : undefined,
                whatsapp_language_code:
                  communicationType === 'whatsapp'
                    ? options?.whatsappLanguageCode || 'en'
                    : undefined,
                whatsapp_template_body_params:
                  communicationType === 'whatsapp'
                    ? options?.whatsappTemplateBodyParams
                    : undefined,
                whatsapp_template_button_url:
                  communicationType === 'whatsapp'
                    ? options?.whatsappTemplateButtonUrl
                    : undefined,
              });

              if (sendError) {
                if (sendError.message?.includes('Function not found')) {
                  console.warn(`Edge Function not deployed yet. Communication record saved but ${communicationType} not sent.`);
                } else {
                  const detailedMessage = await extractFunctionErrorMessage(
                    sendError,
                    `Failed to send ${communicationType}`
                  );
                  console.error(`Failed to send ${communicationType}:`, sendError);
                  return {
                    data: null,
                    error: {
                      message: detailedMessage,
                    },
                  };
                }
              }
            } catch (invokeErr: any) {
              const detailedMessage = await extractFunctionErrorMessage(
                invokeErr,
                'Error calling Edge Function'
              );

              if (invokeErr.message?.includes('Function not found')) {
                console.warn(`Edge Function not deployed yet. Communication record saved but ${communicationType} not sent.`);
              } else {
                console.error('Error calling Edge Function:', invokeErr);
                return {
                  data: null,
                  error: {
                    message: detailedMessage,
                  },
                };
              }
            }
          }
        }
      } catch (sendErr) {
        console.warn('Error calling send-communication Edge Function:', sendErr);
        // Continue - the record is already saved
      }
    }

    return { data: data as ClientCommunication, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Update a client communication record
 */
export async function updateClientCommunication(
  id: string,
  updates: {
    subject?: string | null;
    message?: string;
    sent_at?: string | null;
  }
): Promise<{ data: ClientCommunication | null; error: any }> {
  try {
    const { data, error } = await supabase
      .from('client_communications')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    return { data: data as ClientCommunication, error };
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Delete a client communication record
 */
export async function deleteClientCommunication(
  id: string
): Promise<{ error: any }> {
  try {
    const { error } = await supabase
      .from('client_communications')
      .delete()
      .eq('id', id);

    return { error };
  } catch (error) {
    return { error };
  }
}
