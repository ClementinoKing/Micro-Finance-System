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

interface DisbursementNotificationEmailProps {
  recipientName: string;
  loanNumber: string;
  disbursementAmount: string;
  disbursementDate: string;
  viewLoanUrl?: string;
}

export const DisbursementNotificationEmail = ({
  recipientName,
  loanNumber,
  disbursementAmount,
  disbursementDate,
  viewLoanUrl,
}: DisbursementNotificationEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Loan Disbursed - {loanNumber}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>✅ Loan Disbursed</Heading>
          <Text style={text}>Dear {recipientName},</Text>
          <Text style={text}>
            We are pleased to inform you that your loan has been <strong>disbursed</strong>.
          </Text>
          <Section style={detailsContainer}>
            <Text style={detailLabel}>Loan Number:</Text>
            <Text style={detailValue}>{loanNumber}</Text>
            
            <Text style={detailLabel}>Disbursement Amount:</Text>
            <Text style={detailValue}>{disbursementAmount}</Text>
            
            <Text style={detailLabel}>Disbursement Date:</Text>
            <Text style={detailValue}>{disbursementDate}</Text>
          </Section>
          <Text style={text}>
            The funds have been transferred to your account. Please check your account balance to confirm receipt.
          </Text>
          {viewLoanUrl && (
            <Section style={buttonContainer}>
              <Button style={button} href={viewLoanUrl}>
                View Loan Details
              </Button>
            </Section>
          )}
          <Hr style={hr} />
          <Text style={footer}>
            This is an automated message from Platinum Finance. Please do not reply to this email.
            <br />
            For questions, please contact our support team.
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
