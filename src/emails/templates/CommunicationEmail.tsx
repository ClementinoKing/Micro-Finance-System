import {
  Body,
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

interface CommunicationEmailProps {
  recipientName: string;
  subject: string;
  message: string;
  loanNumber?: string;
  loanId?: string;
}

export const CommunicationEmail = ({
  recipientName,
  subject,
  message,
  loanNumber,
  loanId,
}: CommunicationEmailProps) => {
  // Convert plain text message to HTML, preserving line breaks
  const htmlMessage = message.split('\n').map((line, index) => (
    <Text key={index} style={text}>
      {line || '\u00A0'} {/* Non-breaking space for empty lines */}
    </Text>
  ));

  return (
    <Html>
      <Head />
      <Preview>{subject}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Platinum Finance</Heading>
          <Text style={text}>Dear {recipientName},</Text>
          <Section style={messageContainer}>
            {htmlMessage}
          </Section>
          {loanNumber && (
            <Section style={detailsContainer}>
              <Text style={detailLabel}>Loan Number:</Text>
              <Text style={detailValue}>{loanNumber}</Text>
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

const messageContainer = {
  backgroundColor: '#f9fafb',
  borderRadius: '8px',
  padding: '20px',
  margin: '20px 0',
};

const detailsContainer = {
  backgroundColor: '#f3f4f6',
  borderRadius: '8px',
  padding: '16px',
  margin: '20px 0',
};

const detailLabel = {
  color: '#6b7280',
  fontSize: '14px',
  fontWeight: 'bold',
  margin: '0 0 4px 0',
};

const detailValue = {
  color: '#111827',
  fontSize: '16px',
  fontWeight: '600',
  margin: '0',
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
