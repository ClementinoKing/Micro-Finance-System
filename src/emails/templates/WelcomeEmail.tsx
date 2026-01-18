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

interface WelcomeEmailProps {
  recipientName: string;
  recipientEmail: string;
  loginUrl?: string;
}

export const WelcomeEmail = ({
  recipientName,
  recipientEmail,
  loginUrl = 'https://app.paliponse.com/login',
}: WelcomeEmailProps) => {
  return (
    <Html>
      <Head />
      <Preview>Welcome to Platinum Finance - Your account has been created</Preview>
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Welcome to Platinum Finance</Heading>
          <Text style={text}>Dear {recipientName},</Text>
          <Text style={text}>
            Your account has been successfully created. You can now log in to access your dashboard and manage your loan applications.
          </Text>
          <Section style={buttonContainer}>
            <Button style={button} href={loginUrl}>
              Log In to Dashboard
            </Button>
          </Section>
          <Text style={text}>
            <strong>Your login credentials:</strong>
          </Text>
          <Text style={text}>
            Email: {recipientEmail}
          </Text>
          <Hr style={hr} />
          <Text style={footer}>
            This is an automated message from Platinum Finance. Please do not reply to this email.
            <br />
            If you did not create this account, please contact support immediately.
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
