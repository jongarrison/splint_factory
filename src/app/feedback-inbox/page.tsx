import Link from 'next/link';
import Header from '@/components/navigation/Header';
import { getSurveyDesigns, getSurveyUser } from '@/lib/design-survey-access';
import { FEEDBACK_INBOX_PAGE_SIZE as PAGE_SIZE, FEEDBACK_INBOX_PATH, feedbackJobScope } from '@/lib/feedback-inbox';
import { formatDate } from '@/lib/formatDate';
import { prisma } from '@/lib/prisma';
import { ArchiveFeedbackPageForm, ArchiveFeedbackForm, FeedbackFrequencyForm } from './controls';

const shortJobDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function FeedbackJobLink({ jobId, objectId }: { jobId: string; objectId: string | null }) {
  return (
    <Link href={`/design-jobs/${encodeURIComponent(jobId)}`} className="text-link font-mono">
      {objectId || 'Open job'}
    </Link>
  );
}

function JobFeedbackButton({ jobId }: { jobId: string }) {
  return (
    <Link href={`/design-survey?job=${encodeURIComponent(jobId)}`} className="btn-primary whitespace-nowrap px-2 py-1 text-xs">
      Feedback
    </Link>
  );
}

export default async function FeedbackInboxPage({
  searchParams,
}: { searchParams: Promise<{ archived?: string; after?: string }> }) {
  const user = await getSurveyUser();
  const { archived, after } = await searchParams;
  const showArchived = archived === '1';
  const organizationId = user?.organizationId;
  const designs = organizationId ? await getSurveyDesigns(organizationId) : [];
  const jobs = user && organizationId ? await prisma.designJob.findMany({
    where: {
      ...feedbackJobScope(designs.map(design => design.id)),
      creatorId: user.id,
      owningOrganizationId: organizationId,
      feedbackArchivedAt: showArchived ? { not: null } : null,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    ...(typeof after === 'string' && after ? { cursor: { id: after }, skip: 1 } : {}),
    take: PAGE_SIZE + 1,
    select: { id: true, designId: true, objectId: true, jobLabel: true, createdAt: true, revision: true },
  }) : [];
  const names = new Map(designs.map(design => [design.id, design.name]));
  const pageJobs = jobs.slice(0, PAGE_SIZE).map(job => ({
    ...job,
    title: `${names.get(job.designId)}${job.revision > 1 ? ` (rev. ${job.revision})` : ''}`,
  }));
  const older = jobs.length > PAGE_SIZE ? pageJobs[PAGE_SIZE - 1].id : null;
  const listPath = showArchived ? `${FEEDBACK_INBOX_PATH}?archived=1` : FEEDBACK_INBOX_PATH;
  const jobsLabel = showArchived ? 'Archived jobs' : 'Feedback jobs';

  return (
    <div className="page-shell">
      <Header />
      <main className="page-content space-y-3">
        <h1 className="page-title">Splint Feedback Inbox</h1>
        {user && organizationId ? <>
          <div className="flex justify-center py-2">
            <Link href="/design-survey" className="btn-primary px-5 py-2">General Feedback</Link>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Feedback inbox" className="flex flex-wrap items-center gap-3 text-sm">
              <Link href={FEEDBACK_INBOX_PATH} aria-current={!showArchived ? 'page' : undefined} className="text-link">Inbox</Link>
              <Link href={`${FEEDBACK_INBOX_PATH}?archived=1`} aria-current={showArchived ? 'page' : undefined} className="text-link">Archived</Link>
            </nav>
            <div className="ml-auto flex flex-wrap items-start justify-end gap-3">
              {!showArchived && pageJobs.length > 0 && <ArchiveFeedbackPageForm jobIds={pageJobs.map(job => job.id)} />}
              <FeedbackFrequencyForm frequency={user.feedbackEmailFrequency} />
            </div>
          </div>
          {jobs.length === 0 && <p className="card p-4">{showArchived ? 'No archived jobs.' : 'No jobs awaiting feedback.'}</p>}
          {jobs.length > 0 && (
            <ul aria-label={jobsLabel} className="card divide-y divide-[var(--border)] md:hidden">
              {pageJobs.map(job => (
                <li key={job.id} className="flex min-w-0 items-start gap-2 px-3 py-1.5 text-sm">
                  {!showArchived && <JobFeedbackButton jobId={job.id} />}
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-medium">
                      <FeedbackJobLink jobId={job.id} objectId={job.objectId} />
                      {' '}&middot; {job.title}
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1 py-1 text-xs text-secondary">
                        {job.jobLabel && <><span className="truncate" title={job.jobLabel}>{job.jobLabel}</span><span aria-hidden="true">&middot;</span></>}
                        <time className="shrink-0 whitespace-nowrap" dateTime={job.createdAt.toISOString()}
                          title={formatDate(job.createdAt.toISOString())}>
                          {shortJobDate.format(job.createdAt)}
                        </time>
                      </div>
                      <ArchiveFeedbackForm jobId={job.id} archived={showArchived} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {jobs.length > 0 && (
            <div role="region" aria-label={jobsLabel}
              tabIndex={0} className="card hidden max-h-[65dvh] overflow-auto md:block">
              <table className="w-full border-separate border-spacing-0 text-left text-sm">
                <thead className="sticky top-0 z-10 bg-[var(--surface-secondary)] text-primary">
                  <tr>
                    {(!showArchived ? ['Feedback'] : []).concat('Object ID', 'Type', 'Print Queue Label', 'Created', 'Actions').map(label => (
                      <th key={label} scope="col" className="whitespace-nowrap border-b border-[var(--border)] px-3 py-2">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-secondary">
                  {pageJobs.map(job => (
                    <tr key={job.id}>
                      {!showArchived && <td className="w-px border-b border-[var(--border)] px-3 py-1.5">
                        <JobFeedbackButton jobId={job.id} />
                      </td>}
                      <td className="whitespace-nowrap border-b border-[var(--border)] px-3 py-1.5">
                        <FeedbackJobLink jobId={job.id} objectId={job.objectId} />
                      </td>
                      <td className="border-b border-[var(--border)] px-3 py-1.5">
                        {job.title}
                      </td>
                      <td className="border-b border-[var(--border)] px-3 py-1.5">{job.jobLabel || '-'}</td>
                      <td className="whitespace-nowrap border-b border-[var(--border)] px-3 py-1.5">
                        {formatDate(job.createdAt.toISOString())}
                      </td>
                      <td className="border-b border-[var(--border)] px-3 py-1.5">
                        <ArchiveFeedbackForm jobId={job.id} archived={showArchived} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <nav aria-label="Inbox pages" className="flex gap-4">
            {after && <Link href={listPath} className="text-link">Newest jobs</Link>}
            {older && <Link href={`${listPath}${showArchived ? '&' : '?'}after=${encodeURIComponent(older)}`} className="text-link">Older jobs</Link>}
          </nav>
        </> : <p className="card p-4">An organization account is required to use the feedback inbox.</p>}
      </main>
    </div>
  );
}
