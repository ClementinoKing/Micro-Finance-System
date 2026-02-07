import { supabase } from './supabase';
import { sendCommunicationEmail } from './emailService';

export interface ClientCommunication {
  id: string;
  client_id: string;
  loan_id: string | null;
  communication_type: 'email' | 'sms' | 'phone' | 'in_person' | 'letter';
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
  communicationType: 'email' | 'sms' | 'phone' | 'in_person' | 'letter',
  subject: string | null,
  message: string,
  direction: 'inbound' | 'outbound'
): Promise<{ data: ClientCommunication | null; error: any }> {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { data: null, error: { message: 'User not authenticated' } };
    }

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
        sent_at: direction === 'outbound' ? new Date().toISOString() : null,
        created_by_user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      return { data: null, error };
    }

    // If it's an outbound email or SMS, try to send it via Edge Function
    if (direction === 'outbound' && (communicationType === 'email' || communicationType === 'sms')) {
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
                subject || 'Message from Platinum Finance',
                message,
                loanNumber ?? undefined,
                loanId ?? undefined,
                data.id
              );

              if (emailError) {
                console.error('Failed to send email:', emailError);
              }
            } catch (emailErr) {
              console.error('Error sending email:', emailErr);
            }
          } else if (communicationType === 'sms' && clientData.main_phone) {
            // For SMS, use the edge function directly
            try {
              const { error: sendError } = await supabase.functions.invoke('send-communication', {
                body: {
                  communication_id: data.id,
                  communication_type: 'sms',
                  recipient_phone: clientData.main_phone,
                  recipient_name: recipientName,
                  subject,
                  message,
                  loan_id: loanId,
                },
              });

              if (sendError) {
                if (sendError.message?.includes('Function not found') || sendError.message?.includes('404')) {
                  console.warn('Edge Function not deployed yet. Communication record saved but SMS not sent.');
                } else {
                  console.error('Failed to send SMS:', sendError);
                }
              }
            } catch (invokeErr: any) {
              if (invokeErr.message?.includes('Function not found') || invokeErr.message?.includes('404')) {
                console.warn('Edge Function not deployed yet. Communication record saved but SMS not sent.');
              } else {
                console.error('Error calling Edge Function:', invokeErr);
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
