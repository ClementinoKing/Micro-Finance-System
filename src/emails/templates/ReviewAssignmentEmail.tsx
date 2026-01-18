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

interface ReviewAssignmentEmailProps {
  reviewerName: string;
  applicationNumber: string;
  clientName: string;
  loanAmount: string;
  reviewUrl?: string;
}

export const ReviewAssignmentEmail = ({
  reviewerName,
  applicationNumber,
  clientName,
  loanAmount,
  reviewUrl,
}: ReviewAssignmentEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>New Application Assigned for Review - {applicationNumber}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>📋 New Review Assignment</Heading>
          <Text style={text}>Dear {reviewerName},</Text>
          <Text style={text}>
            A new loan application has been assigned to you for review.
          </Text>
          <Section style={detailsContainer}>
            <Text style={detailLabel}>Application Number:</Text>
            <Text style={detailValue}>{applicationNumber}</Text>
            
            <Text style={detailLabel}>Client Name:</Text>
            <Text style={detailValue}>{clientName}</Text>
            
            <Text style={detailLabel}>Loan Amount:</Text>
            <Text style={detailValue}>{loanAmount}</Text>
          </Section>
          <Text style={text}>
            Please review this application at your earliest convenience.
          </Text>
          {reviewUrl && (
            <Section style={buttonContainer}>
              <Button style={button} href={reviewUrl}>
                Review Application
              </Button>
            </Section>
          )}
          <Hr style={hr} />
          <Text style={footer}>
            This is an automated message from Platinum Finance. Please do not reply to this email.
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
