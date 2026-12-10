'use client';

import { startTransition, useActionState, useOptimistic } from 'react';
import type { FeedbackEmailFrequency } from '@prisma/client';
import { isFeedbackFrequency } from '@/lib/feedback-inbox';
import { archiveFeedbackPage, saveFeedbackFrequency, setFeedbackArchived } from './actions';

const emailOptions = {
  WEEKLY: 'Weekly Email',
  DAILY: 'Daily Email',
  EVERY_JOB: 'Email on every job',
  NEVER: 'Never email',
} satisfies Record<FeedbackEmailFrequency, string>;

export function FeedbackFrequencyForm({ frequency }: { frequency: FeedbackEmailFrequency }) {
  const [state, action, pending] = useActionState(saveFeedbackFrequency, {});
  const [selected, setSelected] = useOptimistic(frequency);
  return (
    <div id="email-frequency" className="scroll-mt-24">
      <label htmlFor="feedback-frequency" className="sr-only">Email frequency</label>
      <select id="feedback-frequency" className="input-field py-1 text-sm" value={selected} disabled={pending}
        onChange={event => {
          const value = event.target.value;
          if (!isFeedbackFrequency(value)) return;
          startTransition(() => {
            setSelected(value);
            action(value);
          });
        }}>
        {Object.entries(emailOptions).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      {state.error && !pending && <p role="alert" className="text-sm alert-error">{state.error}</p>}
      <p role="status" className="sr-only">{pending ? 'Saving email preference.' : state.saved ? 'Email preference saved.' : ''}</p>
    </div>
  );
}

export function ArchiveFeedbackPageForm({ jobIds }: { jobIds: string[] }) {
  const [state, action, pending] = useActionState(archiveFeedbackPage.bind(null, jobIds), {});
  return (
    <form action={action} onSubmit={event => {
      if (!window.confirm('Archive the jobs on this page? You can restore jobs individually from Archived.')) {
        event.preventDefault();
      }
    }}>
      <button type="submit" className="btn-neutral px-3 py-1 text-sm" disabled={pending}>
        {pending ? 'Archiving...' : 'Archive this page'}
      </button>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}
    </form>
  );
}

export function ArchiveFeedbackForm({ jobId, archived }: { jobId: string; archived: boolean }) {
  const [state, action, pending] = useActionState(setFeedbackArchived.bind(null, jobId, !archived), {});
  return (
    <form action={action}>
      <button type="submit" className="text-link py-1 md:py-0" disabled={pending}>{archived ? 'Undo archive' : 'Archive'}</button>
      {state.error && <p role="alert" className="alert-error">{state.error}</p>}
    </form>
  );
}
