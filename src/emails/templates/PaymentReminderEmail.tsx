import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import * as React from 'react';

interface PaymentReminderEmailProps {
  recipientName: string;
  loanNumber: string;
  amountDue: string;
  dueDate: string;
  daysOverdue?: number;
  paymentUrl?: string;
}

export const PaymentReminderEmail = ({
  recipientName,
  loanNumber,
  amountDue,
  dueDate,
  daysOverdue,
  paymentUrl,
}: PaymentReminderEmailProps) => {
  const isOverdue = daysOverdue && daysOverdue > 0;
  
  return (
    <Html>
      <Head />
      <Preview>
        {isOverdue 
          ? `Overdue Payment Reminder - ${loanNumber}` 
          : `Payment Reminder - ${loanNumber}`}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>
            {isOverdue ? '⚠️ Overdue Payment Reminder' : '💳 Payment Reminder'}
          </Heading>
          <Text style={text}>Dear {recipientName},</Text>
          {isOverdue ? (
            <Text style={text}>
              This is a reminder that your payment for loan <strong>{loanNumber}</strong> is <strong style={{ color: '#dc2626' }}>{daysOverdue} day{daysOverdue !== 1 ? 's' : ''} overdue</strong>.
            </Text>
          ) : (
            <Text style={text}>
              This is a friendly reminder that your payment for loan <strong>{loanNumber}</strong> is due soon.
            </Text>
          )}
          <Section style={detailsContainer}>
            <Text style={detailLabel}>Loan Number:</Text>
            <Text style={detailValue}>{loanNumber}</Text>
            
            <Text style={detailLabel}>Amount Due:</Text>
            <Text style={detailValue}>{amountDue}</Text>
            
            <Text style={detailLabel}>Due Date:</Text>
            <Text style={detailValue}>{dueDate}</Text>
            
            {isOverdue && (
              <>
                <Text style={detailLabel}>Days Overdue:</Text>
                <Text style={[detailValue, { color: '#dc2626' }]}>{daysOverdue} day{daysOverdue !== 1 ? 's' : ''}</Text>
              </>
            )}
          </Section>
          <Text style={text}>
            Please make your payment as soon as possible to avoid any additional fees or penalties.
          </Text>
          {paymentUrl && (
            <Section style={buttonContainer}>
              <Button style={button} href={paymentUrl}>
                Make Payment
              </Button>
            </Section>
          )}
          <Hr style={hr} />
          <Text style={footer}>
            This is an automated message from Platinum Finance. Please do not reply to this email.
            <br />
            For payment assistance, please contact our collections department.
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

const main = {
  backgroundColor: '#ffffff',
  fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Ubuntu,sans-serif',
};

const container = {
  backgroundColor: '#ffffff',
  margin: '0 auto',
  padding: '20px 0 48px',
  marginBottom: '64px',
  maxWidth: '600px',
};

const h1 = {
  color: '#1e40af',
  fontSize: '24px',
  fontWeight: 'bold',
  margin: '40px 0',
  padding: '0',
};

const text = {
  color: '#333',
  fontSize: '16px',
  lineHeight: '26px',
  margin: '16px 0',
};

const detailsContainer = {
  backgroundColor: '#f3f4f6',
  borderRadius: '8px',
  padding: '20px',
  margin: '20px 0',
};

const detailLabel = {
  color: '#6b7280',
  fontSize: '14px',
  fontWeight: 'bold',
  margin: '8px 0 4px 0',
};

const detailValue = {
  color: '#111827',
  fontSize: '16px',
  fontWeight: '600',
  margin: '0 0 16px 0',
};

const buttonContainer = {
  padding: '27px 0 27px',
};

const button = {
  backgroundColor: '#1e40af',
  borderRadius: '5px',
  color: '#fff',
  fontSize: '16px',
  fontWeight: 'bold',
  textDecoration: 'none',
  textAlign: 'center' as const,
  display: 'block',
  padding: '12px 20px',
};

const hr = {
  borderColor: '#e6ebf1',
  margin: '20px 0',
};

const footer = {
  color: '#6b7280',
  fontSize: '12px',
  lineHeight: '24px',
  marginTop: '30px',
};
