import React from 'react';
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from '@react-email/components';

const date = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric',
});

export default function FeedbackReminderEmail({ inboxUrl, jobs, count, subject }: {
  inboxUrl: string;
  jobs: { id: string; objectId: string | null; designName: string; createdAt: Date }[];
  count: number;
  subject: string;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{subject}</Preview>
      <Body style={{ backgroundColor: '#f5f5f5', fontFamily: 'Arial, sans-serif', color: '#202124' }}>
        <Container style={{ backgroundColor: '#fff', padding: '24px', margin: '24px auto' }}>
          <Heading as="h1" style={{ fontSize: '22px' }}>{subject}</Heading>
          <Text>Tell us how your splint{count === 1 ? '' : 's'} fit, how they printed, or what we could improve.</Text>
          <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead><tr>{['Object ID', 'Splint Type', 'Created'].map(label =>
              <th key={label} scope="col" style={{ padding: '6px' }}>{label}</th>)}</tr></thead>
            <tbody>{jobs.map(job => (
              <tr key={job.id}>
                <td style={{ padding: '6px' }}>{job.objectId || '-'}</td>
                <td style={{ padding: '6px' }}>{job.designName}</td>
                <td style={{ padding: '6px' }}>{date.format(job.createdAt)}</td>
              </tr>
            ))}</tbody>
          </table>
          {count > jobs.length && <Text>Open the inbox to see the other {count - jobs.length}.</Text>}
          <Button href={inboxUrl} style={{ backgroundColor: '#1754a3', color: '#fff', padding: '10px 16px', marginTop: '16px' }}>
            Open Splint Feedback Inbox
          </Button>
        </Container>
      </Body>
    </Html>
  );
}
