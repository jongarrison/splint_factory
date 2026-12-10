import Link from 'next/link';
import { notFound } from 'next/navigation';
import Header from '@/components/navigation/Header';
import { getAllDesigns } from '@/designs/registry';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { buildBrowserData } from './browser-data';
import DesignInputBrowser from './design-input-browser';

export default async function DesignInputBrowserPage({
  searchParams,
}: { searchParams: Promise<{ design?: string | string[] }> }) {
  const session = await auth();
  if (!session?.user?.id) notFound();
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });
  if (user?.role !== 'SYSTEM_ADMIN') notFound();

  const { design: slug = 'infinity-extend' } = await searchParams;
  const designs = getAllDesigns();
  const design = designs.find(entry => entry.slug === slug);
  if (!design) notFound();

  const jobs = await prisma.designJob.findMany({
    where: { designId: design.id, objectId: { not: null }, isDebugRequest: false },
    orderBy: [{ createdAt: 'desc' }, { objectId: 'asc' }],
    select: {
      objectId: true,
      inputParameters: true,
      processCompletedAt: true,
      isProcessSuccessful: true,
      auditEvents: {
        where: { eventType: 'DESIGN_PROCESSING_FAILED' },
        select: { id: true },
        take: 1,
      },
      printJobs: {
        select: { printCompletedAt: true, outcome: true, printAcceptance: true },
      },
    },
  });
  const data = buildBrowserData(design, jobs.flatMap(job =>
    job.objectId ? [{ ...job, objectId: job.objectId }] : []
  ));

  return (
    <div className="page-shell">
      <Header />
      <main className="page-content space-y-4">
        <Link href="/admin" className="text-link text-sm">System Status</Link>
        <h1 className="page-title">Design Input Browser</h1>
        <p className="text-secondary">
          Current inputs are shown. Recorded outcomes are best effort for the object ID and may come
          from an earlier refit. No recorded failure does not mean a job never failed.
        </p>
        <DesignInputBrowser
          key={design.slug}
          design={design.slug}
          designs={designs.map(({ slug, name }) => ({ slug, name }))}
          {...data}
        />
      </main>
    </div>
  );
}
