'use client';

import React, { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/navigation/Header';

interface ProcessorStatus {
  isHealthy: boolean;
  secondsSinceLastPing: number | null;
  lastPingTime: string | null;
  keepWarmUntil: string | null;
  keepWarmRemainingSeconds: number;
  version: string | null;
}

interface QueueSummary {
  neverStartedCount: number;
  stuckJobsCount: number;
  processingCount: number;
  recentlyCompletedCount: number;
  failedLast24h: number;
  successLast24h: number;
  successRate24h: number | null;
}

interface Metrics {
  avgProcessingTimeMs: number | null;
  avgProcessingTimeSec: number | null;
  processingTimeTrend: 'faster' | 'slower' | 'stable' | null;
  processingTimeTrendPercent: number | null;
  throughputPerHour: Array<{ hour: number; count: number }>;
  avgThroughputPerHour: number;
  errorBreakdown: Array<{ type: string; count: number }>;
  algorithmStats: Array<{ algorithm: string; name: string; count: number }>;
  orgStats: Array<{ org: string; count: number }>;
  queueDepthTrend: {
    current: number;
    description: string;
  };
}

interface Job {
  id: string;
  createdAt: string;
  processStartedAt?: string;
  processCompletedAt?: string;
  isProcessSuccessful?: boolean;
  isDebugRequest?: boolean;
  objectId: string | null;
  design: {
    name: string;
  };
  creator?: {
    name: string | null;
    email: string;
  };
  owningOrganization?: {
    name: string;
  };
}

interface MaintenanceSettings {
  maintenanceModeEnabled: boolean;
  maintenanceMessage: string | null;
}

interface InternalTaskStatus {
  key: string;
  label: string;
  description?: string;
  intervalMs: number;
  isRunning: boolean;
  runCount: number;
  successCount: number;
  errorCount: number;
  lastRunStartedAt: string | null;
  lastRunCompletedAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  nextRunAt: string | null;
}

interface AuditEventTypeSummary {
  eventType: string;
  channel: string;
  count: number;
  lastSeenAt: string;
  buckets: number[];
}

interface AuditSummary {
  totalEvents: number;
  channelCount: number;
  eventTypeCount: number;
  bucketStarts: string[];
  eventTypes: AuditEventTypeSummary[];
}

interface SiteAlertAdmin {
  id: string;
  name: string | null;
  email: string;
  siteAlertOptIn: boolean;
}

interface SiteAlertApiUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
  siteAlertOptIn?: boolean;
}

interface QueueData {
  timestamp: string;
  processor: ProcessorStatus;
  summary: QueueSummary;
  metrics: Metrics;
  queues: {
    neverStarted: Job[];
    stuckJobs: Job[];
    processing: Job[];
    recentlyCompleted: Job[];
  };
  maintenance: MaintenanceSettings;
  auditSummary: AuditSummary;
  internalTasks: InternalTaskStatus[];
}

interface MoreInfoRow {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  data: {
    city: string;
    stateProvince: string;
    country: string;
    phone?: string;
    organization: string;
    medicalSpecialty: string;
    interestedWaitlist: boolean;
    interestedInfo: boolean;
    interestedUpdates: boolean;
    notes?: string;
  };
}

interface ConferenceOrganization {
  id: string;
  name: string;
  isActive: boolean;
}

interface ConferenceUrl {
  label: string;
  href: string;
}

export default function SystemStatusPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [queueData, setQueueData] = useState<QueueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingMaintenance, setSavingMaintenance] = useState(false);
  const [maintenanceEnabled, setMaintenanceEnabled] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [healthCheckLoading, setHealthCheckLoading] = useState(false);
  const [healthCheckResult, setHealthCheckResult] = useState<string | null>(null);
  const [siteAlertAdmins, setSiteAlertAdmins] = useState<SiteAlertAdmin[]>([]);
  const [updatingSiteAlertUserId, setUpdatingSiteAlertUserId] = useState<string | null>(null);
  const [testAlertLoading, setTestAlertLoading] = useState(false);
  const [testAlertResult, setTestAlertResult] = useState<string | null>(null);
  const [moreInfoRequests, setMoreInfoRequests] = useState<MoreInfoRow[]>([]);
  const [moreInfoExpanded, setMoreInfoExpanded] = useState<string | null>(null);
  const [digestSending, setDigestSending] = useState(false);
  const [digestResult, setDigestResult] = useState<string | null>(null);
  const [conferenceEnabled, setConferenceEnabled] = useState(false);
  const [conferenceOrganizationId, setConferenceOrganizationId] = useState('');
  const [conferenceOrganizations, setConferenceOrganizations] = useState<ConferenceOrganization[]>([]);
  const [savingConference, setSavingConference] = useState(false);
  const [conferenceUrls, setConferenceUrls] = useState<ConferenceUrl[]>([]);

  useEffect(() => {
    if (status === 'loading') return;
    
    if (!session?.user || session.user.role !== 'SYSTEM_ADMIN') {
      router.push('/');
      return;
    }

    fetchQueueStatus();
    fetchSiteAlertAdmins();
    fetchMoreInfoRequests();
    fetchConferenceSettings();
  }, [session, status, router]);

  useEffect(() => {
    const path = '/conference';
    const productionUrl = `https://splintfactory.com${path}`;
    const isLocal = ['localhost', '127.0.0.1', 'splintserver.local'].includes(window.location.hostname);

    if (isLocal) {
      const port = window.location.port || '3000';
      setConferenceUrls([
        { label: 'Local development (this Mac)', href: `http://localhost:${port}${path}` },
        { label: 'Local network / mobile QR', href: `http://splintserver.local:${port}${path}` },
        { label: 'Production', href: productionUrl },
      ]);
      return;
    }

    const currentUrl = `${window.location.origin}${path}`;
    setConferenceUrls([
      ...(currentUrl !== productionUrl ? [{ label: 'Current deployment', href: currentUrl }] : []),
      { label: 'Production', href: productionUrl },
    ]);
  }, []);

  const fetchQueueStatus = async () => {
    try {
      const response = await fetch('/api/admin/system-status');
      if (!response.ok) throw new Error('Failed to fetch queue status');
      const data = await response.json();
      setQueueData({
        ...data,
        internalTasks: data.internalTasks || [],
      });
      setMaintenanceEnabled(data.maintenance.maintenanceModeEnabled);
      setMaintenanceMessage(data.maintenance.maintenanceMessage || '');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const fetchSiteAlertAdmins = async () => {
    try {
      const response = await fetch('/api/users');
      if (!response.ok) throw new Error('Failed to fetch users');

      const users: SiteAlertApiUser[] = await response.json();
      const admins: SiteAlertAdmin[] = users
        .filter((user) => user.role === 'SYSTEM_ADMIN')
        .map((user) => ({
          id: user.id,
          name: user.name,
          email: user.email,
          siteAlertOptIn: Boolean(user.siteAlertOptIn),
        }))
        .sort((a: SiteAlertAdmin, b: SiteAlertAdmin) => a.email.localeCompare(b.email));

      setSiteAlertAdmins(admins);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch site alert admins');
    }
  };

  const fetchMoreInfoRequests = async () => {
    try {
      const response = await fetch('/api/admin/more-info-requests');
      if (!response.ok) {
        console.error('[Admin] more-info-requests fetch failed:', response.status, await response.text());
        return;
      }
      const rows = await response.json() as MoreInfoRow[];
      setMoreInfoRequests(rows);
    } catch (err) {
      console.error('[Admin] more-info-requests fetch error:', err);
    }
  };

  const fetchConferenceSettings = async () => {
    try {
      const response = await fetch('/api/admin/conference-settings');
      if (!response.ok) throw new Error('Failed to fetch conference settings');
      const data = await response.json();
      setConferenceEnabled(Boolean(data.conferenceRegistrationEnabled));
      setConferenceOrganizationId(data.conferenceOrganizationId || '');
      setConferenceOrganizations(data.organizations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch conference settings');
    }
  };

  const handleDownloadMoreInfoCsv = async () => {
    const response = await fetch('/api/admin/more-info-requests', { method: 'POST' });
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `more-info-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMaintenanceToggle = async () => {
    setSavingMaintenance(true);
    try {
      const response = await fetch('/api/admin/system-status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          maintenanceModeEnabled: maintenanceEnabled,
          maintenanceMessage: maintenanceMessage || null
        })
      });
      if (!response.ok) throw new Error('Failed to update maintenance mode');
      await fetchQueueStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update maintenance mode');
    } finally {
      setSavingMaintenance(false);
    }
  };

  const handleConferenceSettingsSave = async () => {
    setSavingConference(true);
    setError(null);
    try {
      const response = await fetch('/api/admin/conference-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conferenceRegistrationEnabled: conferenceEnabled,
          conferenceOrganizationId: conferenceOrganizationId || null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to save conference settings');
      await fetchConferenceSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save conference settings');
    } finally {
      setSavingConference(false);
    }
  };

  const handleSiteAlertToggle = async (userId: string, siteAlertOptIn: boolean) => {
    setUpdatingSiteAlertUserId(userId);
    setError(null);

    try {
      const response = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, siteAlertOptIn }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to update site alert subscription');
      }

      setSiteAlertAdmins((previous) =>
        previous.map((admin) =>
          admin.id === userId
            ? { ...admin, siteAlertOptIn }
            : admin,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update site alert subscription');
    } finally {
      setUpdatingSiteAlertUserId(null);
    }
  };

  const handleSendDigestNow = async () => {
    setDigestSending(true);
    setDigestResult(null);
    try {
      const response = await fetch('/api/admin/daily-digest/send', { method: 'POST' });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Failed to send digest');
      const checkStatus = payload?.digestSelfCheck?.status;
      const checkObjectId = payload?.digestSelfCheck?.objectId;
      const checkDuration = payload?.digestSelfCheck?.durationSeconds;
      const checkDetail = payload?.digestSelfCheck?.failurePreview;
      const summary = checkStatus
        ? ` Digest self-check: ${checkStatus}${checkObjectId ? ` (${checkObjectId})` : ''}${checkDuration != null ? ` in ${Number(checkDuration).toFixed(1)}s` : ''}.`
        : '';
      const detailSuffix = checkDetail ? ` ${checkDetail}` : '';
      setDigestResult(`Digest sent to ${payload.recipientCount} recipient(s).${summary}${detailSuffix}`);
    } catch (err) {
      setDigestResult(err instanceof Error ? err.message : 'Failed to send digest');
    } finally {
      setDigestSending(false);
    }
  };

  const handleSendTestAlert = async () => {
    setTestAlertLoading(true);
    setTestAlertResult(null);

    try {
      const response = await fetch('/api/admin/notifications/test', {
        method: 'POST',
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to send test alert');
      }

      setTestAlertResult(`Test alert sent to ${payload.recipientCount} recipient(s).`);
    } catch (err) {
      setTestAlertResult(err instanceof Error ? err.message : 'Failed to send test alert');
    } finally {
      setTestAlertLoading(false);
    }
  };

  const handleHealthCheck = async () => {
    setHealthCheckLoading(true);
    setHealthCheckResult(null);
    try {
      // Create the health check job
      const response = await fetch('/api/admin/system-status', {
        method: 'POST'
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to create health check job');
      }
      const { id: jobId, objectId } = await response.json();
      setHealthCheckResult(`Waiting for processor to complete job ${objectId}...`);

      // Poll for completion (5s interval, 5 min max)
      const maxWaitMs = 5 * 60 * 1000;
      const pollIntervalMs = 5000;
      const startTime = Date.now();

      while (Date.now() - startTime < maxWaitMs) {
        await new Promise(r => setTimeout(r, pollIntervalMs));
        const statusResp = await fetch('/api/admin/system-status');
        if (!statusResp.ok) continue;
        const statusData = await statusResp.json();
        setQueueData({
          ...statusData,
          internalTasks: statusData.internalTasks || [],
        });

        // Check all completed/processing queues for our job
        const allJobs = [
          ...statusData.queues.recentlyCompleted,
          ...statusData.queues.neverStarted,
          ...statusData.queues.processing,
          ...statusData.queues.stuckJobs
        ];
        const ourJob = allJobs.find((j: Job) => j.id === jobId);

        if (ourJob?.processCompletedAt) {
          const elapsed = Math.round((Date.now() - startTime) / 1000);
          if (ourJob.isProcessSuccessful) {
            setHealthCheckResult(`Processor OK - job ${objectId} completed in ${elapsed}s`);
          } else {
            setHealthCheckResult(`Processor FAILED - job ${objectId} failed after ${elapsed}s`);
          }
          setHealthCheckLoading(false);
          return;
        }

        // Update status message based on job state
        if (ourJob?.processStartedAt) {
          setHealthCheckResult(`Processing job ${objectId}...`);
        }
      }

      setHealthCheckResult(`Timed out waiting for job ${objectId} to complete (5 min)`);
    } catch (err) {
      setHealthCheckResult(err instanceof Error ? err.message : 'Failed to create health check job');
    } finally {
      setHealthCheckLoading(false);
    }
  };

  if (status === 'loading' || loading) {
    return (
      <div className="page-shell flex items-center justify-center" data-testid="admin-loading">
        <div className="text-lg text-secondary">Loading...</div>
      </div>
    );
  }

  if (!session?.user || session.user.role !== 'SYSTEM_ADMIN') {
    return null;
  }

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleString();
  };

  const getTimeDiff = (timestamp: string) => {
    const diff = Date.now() - new Date(timestamp).getTime();
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    if (minutes > 0) return `${minutes}m ${seconds}s ago`;
    return `${seconds}s ago`;
  };

  const getCompletedTimeDiff = (timestamp: string) => {
    const totalMinutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000));
    if (totalMinutes < 1) return 'Less than 1m ago';

    const days = Math.floor(totalMinutes / (24 * 60));
    const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
    const minutes = totalMinutes % 60;
    const parts = [
      days > 0 ? `${days}d` : null,
      hours > 0 ? `${hours}h` : null,
      minutes > 0 ? `${minutes}m` : null,
    ].filter(Boolean);

    return `${parts.join(' ')} ago`;
  };

  // Render keep-warm lease remaining as e.g. "9m 42s" or "37s".
  const formatKeepWarmRemaining = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  };

  const formatAuditEventType = (eventType: string) => {
    return eventType.replaceAll('_', ' ');
  };

  const formatAuditLastSeen = (timestamp: string) => {
    const totalMinutes = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 60000));
    if (totalMinutes < 1) return 'Just now';
    if (totalMinutes < 60) return `${totalMinutes}m ago`;
    return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m ago`;
  };

  const isAuditFailure = (eventType: string) => eventType.includes('FAILED');

  return (
    <div className="page-shell" data-testid="admin-page">
      <Header />
      <div className="container mx-auto p-6 max-w-7xl">
        <div className="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <h1 className="page-title">System Status</h1>
          <details className="text-sm">
            <summary className="cursor-pointer text-link">Dev Tools</summary>
            <Link href="/admin/design-input-browser" className="mt-2 block text-link">
              Design Input Browser
            </Link>
          </details>
        </div>

      {error && (
        <div className="alert-error mb-4" data-testid="alert-error">
          Error: {error}
        </div>
      )}

      {queueData && (
        <>
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Conference Registration</h2>
            <div className="card p-4 space-y-4" data-testid="conference-settings-card">
              <div>
                <h3 className="text-sm font-medium text-secondary mb-2">Conference URLs</h3>
                <div className="space-y-2" data-testid="conference-urls">
                  {conferenceUrls.map((url) => (
                    <div key={url.href} className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3 text-sm">
                      <span className="text-muted sm:w-48 flex-shrink-0">{url.label}</span>
                      <a href={url.href} target="_blank" rel="noreferrer" className="text-link break-all">
                        {url.href}
                      </a>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="conferenceOrganization" className="block text-sm font-medium text-secondary mb-1">
                  Conference Organization
                </label>
                <select
                  id="conferenceOrganization"
                  value={conferenceOrganizationId}
                  onChange={(event) => setConferenceOrganizationId(event.target.value)}
                  className="input-field"
                  data-testid="conference-organization-select"
                >
                  <option value="">Select Organization</option>
                  {conferenceOrganizations.map((organization) => (
                    <option key={organization.id} value={organization.id} disabled={!organization.isActive}>
                      {organization.name}{organization.isActive ? '' : ' (inactive)'}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-3 text-sm font-medium text-secondary">
                <input
                  type="checkbox"
                  checked={conferenceEnabled}
                  onChange={(event) => setConferenceEnabled(event.target.checked)}
                  className="w-5 h-5 rounded"
                  data-testid="conference-enabled-checkbox"
                />
                Enable conference registration at /conference
              </label>
              <button
                onClick={handleConferenceSettingsSave}
                disabled={savingConference || (conferenceEnabled && !conferenceOrganizationId)}
                className="btn-primary px-4 py-2 disabled:opacity-50"
                data-testid="save-conference-settings"
              >
                {savingConference ? 'Saving...' : 'Save Conference Settings'}
              </button>
            </div>
          </div>

          {/* Maintenance Mode Control */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Maintenance Mode</h2>
            <div className="card p-4" data-testid="maintenance-card">
              <div className="flex items-center gap-3 mb-3">
                <input
                  type="checkbox"
                  id="maintenanceMode"
                  checked={maintenanceEnabled}
                  onChange={(e) => setMaintenanceEnabled(e.target.checked)}
                  className="w-5 h-5 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
                />
                <label htmlFor="maintenanceMode" className="text-sm font-medium text-secondary">
                  Enable Maintenance Mode
                </label>
              </div>
              <div className="mb-3">
                <label htmlFor="maintenanceMessage" className="block text-sm font-medium text-secondary mb-1">
                  Maintenance Message
                </label>
                <textarea
                  id="maintenanceMessage"
                  value={maintenanceMessage}
                  onChange={(e) => setMaintenanceMessage(e.target.value)}
                  rows={3}
                  className="input-field"
                  placeholder="Enter a message to display to users during maintenance..."
                />
              </div>
              <button
                onClick={handleMaintenanceToggle}
                disabled={savingMaintenance}
                className="btn-primary px-4 py-2"
                data-testid="save-maintenance-btn"
              >
                {savingMaintenance ? 'Saving...' : 'Save Maintenance Settings'}
              </button>
              {maintenanceEnabled && (
                <div className="alert-warning mt-3 p-3 rounded text-sm">
                  Maintenance mode is currently <strong>enabled</strong>. Users will see the maintenance banner.
                </div>
              )}
            </div>
          </div>

          {/* Processor Health */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Processor Health</h2>
            <div className="card p-4 grid grid-cols-1 md:grid-cols-2 gap-6" data-testid="processor-health-card">
              {/* Left: Polling Status */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                    <h3 className="text-sm font-semibold text-secondary">Polling Status</h3>
                  <button
                    onClick={fetchQueueStatus}
                    className="text-muted hover:text-secondary text-xl leading-none"
                    title="Refresh"
                  >&#x21bb;</button>
                </div>
                <div className="text-sm text-secondary">
                  Last ping: {queueData.processor.lastPingTime ? (
                    <>
                      {formatTimestamp(queueData.processor.lastPingTime)}
                      {' '}({queueData.processor.secondsSinceLastPing}s ago)
                    </>
                  ) : <span className="text-[var(--status-error-text)] font-semibold">Never</span>}
                </div>
                <div className="text-sm text-secondary mt-1">
                  Keep-warm: {queueData.processor.keepWarmRemainingSeconds > 0 ? (
                    <>
                      <span className="text-[var(--status-success-text)] font-semibold">Active</span>
                      {' — '}
                      {formatKeepWarmRemaining(queueData.processor.keepWarmRemainingSeconds)} remaining
                    </>
                  ) : (
                    <span className="text-muted">Inactive</span>
                  )}
                </div>
                <div className="text-sm text-secondary mt-1">
                  Version: {queueData.processor.version || <span className="text-muted">Unknown</span>}
                </div>
              </div>

              {/* Right: End-to-End Check */}
              <div>
                <h3 className="text-sm font-semibold text-secondary mb-2">End-to-End Check</h3>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleHealthCheck}
                    disabled={healthCheckLoading}
                    className="btn-primary px-4 py-2 text-sm"
                    data-testid="health-check-btn"
                  >
                    {healthCheckLoading ? 'Checking...' : 'Check Design Processor'}
                  </button>
                </div>
                {healthCheckResult && (
                  <div className="mt-2 text-sm text-secondary">{healthCheckResult}</div>
                )}
              </div>
            </div>
          </div>

          {/* Site Alerts */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Site Alerts</h2>
            <div className="card p-4" data-testid="site-alerts-card">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <p className="text-sm text-secondary">
                  SYSTEM_ADMIN users can opt in for processor offline email alerts.
                </p>
                <button
                  onClick={handleSendTestAlert}
                  disabled={testAlertLoading}
                  className="btn-primary px-4 py-2 text-sm"
                  data-testid="send-site-alert-test-btn"
                >
                  {testAlertLoading ? 'Sending...' : 'Send Test Alert'}
                </button>
              </div>

              {testAlertResult && (
                <div className="alert-info mb-4" data-testid="site-alert-test-result">
                  {testAlertResult}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="data-table" data-testid="site-alert-admin-table">
                  <thead>
                    <tr>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Subscribed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {siteAlertAdmins.map((admin) => (
                      <tr key={admin.id}>
                        <td className="px-3 py-2 text-sm">{admin.name || 'Unnamed'}</td>
                        <td className="px-3 py-2 text-sm text-secondary">{admin.email}</td>
                        <td className="px-3 py-2 text-sm">
                          <label className="inline-flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={admin.siteAlertOptIn}
                              disabled={updatingSiteAlertUserId === admin.id}
                              onChange={(event) => handleSiteAlertToggle(admin.id, event.target.checked)}
                              className="w-4 h-4"
                            />
                            <span className="text-secondary">
                              {admin.siteAlertOptIn ? 'Enabled' : 'Disabled'}
                            </span>
                          </label>
                        </td>
                      </tr>
                    ))}
                    {siteAlertAdmins.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-3 py-4 text-sm text-muted text-center">
                          No SYSTEM_ADMIN users found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Audit Activity */}
          <div className="mb-6">
            <div className="flex items-center justify-between gap-4 mb-3">
              <h2 className="text-xl font-semibold text-primary">Audit Activity — Last 24 Hours</h2>
              <Link href="/admin/audit-log" className="text-link text-sm whitespace-nowrap">
                View Full Audit Log
              </Link>
            </div>
            <div className="card overflow-hidden" data-testid="audit-summary-card">
              <div className="px-4 py-3 border-b border-[var(--border)] text-sm text-secondary">
                {queueData.auditSummary.totalEvents.toLocaleString()} total events
                {' · '}{queueData.auditSummary.channelCount} channels
                {' · '}{queueData.auditSummary.eventTypeCount} event types
              </div>
              <div className="overflow-x-auto">
                <table className="data-table" data-testid="audit-summary-table">
                  <thead>
                    <tr>
                      <th className="px-3 py-2">Event</th>
                      <th className="px-3 py-2">Channel</th>
                      <th className="px-3 py-2 text-right">Count</th>
                      <th className="px-3 py-2">Last Seen</th>
                      <th className="px-3 py-2">Activity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueData.auditSummary.eventTypes.map(event => {
                      const maxBucketCount = Math.max(1, ...event.buckets);
                      const auditLogUrl = `/admin/audit-log?eventType=${encodeURIComponent(event.eventType)}`;
                      return (
                        <tr
                          key={event.eventType}
                          className="cursor-pointer"
                          onClick={() => router.push(auditLogUrl)}
                          title={`View ${formatAuditEventType(event.eventType).toLowerCase()} events`}
                        >
                          <td className="px-3 py-2 text-sm font-medium text-primary whitespace-nowrap">
                            <Link
                              href={auditLogUrl}
                              className="text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]"
                              onClick={clickEvent => clickEvent.stopPropagation()}
                            >
                              {formatAuditEventType(event.eventType)}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-sm text-secondary">{event.channel}</td>
                          <td className={`px-3 py-2 text-sm text-right font-semibold ${isAuditFailure(event.eventType) ? 'text-[var(--status-error-text)]' : 'text-primary'}`}>
                            {event.count.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-sm text-secondary whitespace-nowrap" title={formatTimestamp(event.lastSeenAt)}>
                            {formatAuditLastSeen(event.lastSeenAt)}
                          </td>
                          <td className="px-3 py-2">
                            <div
                              className="flex items-end gap-1 h-7 min-w-36"
                              aria-label={`${event.count} ${formatAuditEventType(event.eventType).toLowerCase()} events over the last 24 hours`}
                            >
                              {event.buckets.map((count, index) => (
                                <div
                                  key={queueData.auditSummary.bucketStarts[index]}
                                  className={`w-2 rounded-sm ${count > 0 ? (isAuditFailure(event.eventType) ? 'bg-[var(--status-error-text)]' : 'bg-[var(--accent-blue)]') : 'bg-[var(--border)]'}`}
                                  style={{ height: count > 0 ? `${Math.max(4, Math.round((count / maxBucketCount) * 28))}px` : '2px' }}
                                  title={`${new Date(queueData.auditSummary.bucketStarts[index]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: ${count}`}
                                />
                              ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {queueData.auditSummary.eventTypes.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-sm text-muted text-center">
                          No audit events recorded in the last 24 hours.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Internal Task Runtime */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Internal Task Runtime</h2>
            <div className="card p-4" data-testid="internal-task-runtime-card">
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="px-3 py-2">Task</th>
                      <th className="px-3 py-2">Interval</th>
                      <th className="px-3 py-2">Runs</th>
                      <th className="px-3 py-2">Last Success</th>
                      <th className="px-3 py-2">Last Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queueData.internalTasks.map((task) => (
                      <tr key={task.key}>
                        <td className="px-3 py-2 text-sm">
                          <div className="font-medium text-primary">{task.label}</div>
                          {task.description && <div className="text-xs text-muted">{task.description}</div>}
                        </td>
                        <td className="px-3 py-2 text-sm text-secondary">
                          {Math.round(task.intervalMs / 1000)}s
                        </td>
                        <td className="px-3 py-2 text-sm text-secondary">
                          {task.runCount} total ({task.successCount} ok / {task.errorCount} failed)
                        </td>
                        <td className="px-3 py-2 text-sm text-secondary">
                          {task.lastSuccessAt ? formatTimestamp(task.lastSuccessAt) : 'Never'}
                        </td>
                        <td className="px-3 py-2 text-sm">
                          {task.lastErrorAt ? (
                            <span className="text-[var(--status-error-text)]">
                              {formatTimestamp(task.lastErrorAt)}
                              {task.lastErrorMessage ? ` - ${task.lastErrorMessage}` : ''}
                            </span>
                          ) : (
                            <span className="text-secondary">None</span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {queueData.internalTasks.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-sm text-muted text-center">
                          No internal tasks registered yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Queue Summary */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Queue Summary</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4" data-testid="queue-summary">
              <div className="p-4 rounded-lg bg-[var(--status-pending-bg)] border border-[var(--status-pending-text)]">
                <div className="text-3xl font-bold text-[var(--status-pending-text)]">{queueData.summary.neverStartedCount}</div>
                <div className="text-sm text-[var(--status-pending-text)]">Never Started</div>
              </div>
              <div className="p-4 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-text)]">
                <div className="text-3xl font-bold text-[var(--status-warning-text)]">{queueData.summary.stuckJobsCount}</div>
                <div className="text-sm text-[var(--status-warning-text)]">Stuck Jobs</div>
              </div>
              <div className="p-4 rounded-lg bg-[var(--surface-secondary)] border border-[var(--accent-purple)]">
                <div className="text-3xl font-bold text-[var(--accent-purple)]">{queueData.summary.processingCount}</div>
                <div className="text-sm text-[var(--accent-purple)]">Processing Now</div>
              </div>
              <div className="p-4 rounded-lg bg-[var(--status-success-bg)] border border-[var(--status-success-text)]">
                <div className="text-3xl font-bold text-[var(--status-success-text)]">{queueData.summary.recentlyCompletedCount}</div>
                <div className="text-sm text-[var(--status-success-text)]">Completed (24h)</div>
              </div>
            </div>
            
            {/* 24-hour stats */}
            <div className="card p-4" data-testid="stats-24h-card">
              <h3 className="font-semibold mb-2 text-primary">Last 24 Hours</h3>
              <div className="grid grid-cols-3 gap-4 text-center">
                <div>
                  <div className="text-2xl font-bold text-[var(--status-success-text)]">{queueData.summary.successLast24h}</div>
                  <div className="text-xs text-muted">Successful</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[var(--status-error-text)]">{queueData.summary.failedLast24h}</div>
                  <div className="text-xs text-muted">Failed</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[var(--accent-blue)]">
                    {queueData.summary.successRate24h !== null ? `${queueData.summary.successRate24h}%` : 'N/A'}
                  </div>
                  <div className="text-xs text-muted">Success Rate</div>
                </div>
              </div>
            </div>
          </div>

          {/* Advanced Metrics */}
          <div className="mb-6">
            <h2 className="text-xl font-semibold mb-3 text-primary">Performance Metrics</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
              {/* Average Processing Time */}
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-secondary mb-2">Avg Processing Time</h3>
                <div className="text-2xl font-bold">
                  {queueData.metrics.avgProcessingTimeSec !== null 
                    ? `${queueData.metrics.avgProcessingTimeSec}s` 
                    : 'N/A'}
                </div>
                {queueData.metrics.processingTimeTrend && (
                  <div className={`text-sm mt-1 ${
                    queueData.metrics.processingTimeTrend === 'faster' ? 'text-[var(--status-success-text)]' :
                    queueData.metrics.processingTimeTrend === 'slower' ? 'text-[var(--status-error-text)]' :
                    'text-secondary'
                  }`}>
                    {queueData.metrics.processingTimeTrend === 'faster' && '↓ Faster'}
                    {queueData.metrics.processingTimeTrend === 'slower' && '↑ Slower'}
                    {queueData.metrics.processingTimeTrend === 'stable' && '→ Stable'}
                    {queueData.metrics.processingTimeTrendPercent !== null && 
                      ` (${Math.abs(queueData.metrics.processingTimeTrendPercent)}%)`}
                  </div>
                )}
              </div>
              
              {/* Throughput */}
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-secondary mb-2">Avg Throughput</h3>
                <div className="text-2xl font-bold text-primary">{queueData.metrics.avgThroughputPerHour}</div>
                <div className="text-sm text-muted">jobs/hour</div>
              </div>
              
              {/* Queue Depth */}
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-secondary mb-2">Queue Depth</h3>
                <div className="text-2xl font-bold text-primary">{queueData.metrics.queueDepthTrend.current}</div>
                <div className="text-sm text-muted">pending jobs</div>
              </div>
              
              {/* Total Processed 24h */}
              <div className="card p-4">
                <h3 className="text-sm font-semibold text-secondary mb-2">24h Total</h3>
                <div className="text-2xl font-bold text-primary">
                  {queueData.summary.successLast24h + queueData.summary.failedLast24h}
                </div>
                <div className="text-sm text-muted">jobs processed</div>
              </div>
            </div>
            
            {/* Throughput Chart */}
            <div className="card p-4 mb-4">
              <h3 className="text-sm font-semibold text-secondary mb-3">Hourly Throughput (Last 24h)</h3>
              <div className="flex items-end gap-1 h-32 border-l border-b border-[var(--border)] pl-1 pb-1">
                {queueData.metrics.throughputPerHour.map((bucket, idx) => {
                  const maxCount = Math.max(...queueData.metrics.throughputPerHour.map(b => b.count), 1);
                  const heightPercent = bucket.count === 0 ? 2 : Math.max((bucket.count / maxCount) * 100, 5);
                  return (
                    <div key={idx} className="flex-1 flex flex-col items-center justify-end" style={{ height: '100%' }}>
                      <div 
                        className="w-full bg-[var(--accent-blue)] rounded-t hover:bg-[var(--accent-blue-hover)] transition-colors cursor-pointer"
                        style={{ height: `${heightPercent}%`, minHeight: bucket.count > 0 ? '4px' : '2px' }}
                        title={`${24 - bucket.hour}h ago: ${bucket.count} jobs`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between text-xs text-muted mt-2">
                <span>24h ago</span>
                <span>Now</span>
              </div>
            </div>
            
            {/* Error Breakdown & Algorithm Stats */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Error Breakdown */}
              {queueData.metrics.errorBreakdown.length > 0 && (
                <div className="card p-4">
                  <h3 className="text-sm font-semibold text-secondary mb-3">Error Breakdown (24h)</h3>
                  <div className="space-y-2">
                    {queueData.metrics.errorBreakdown.map((error, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm text-secondary">{error.type}</span>
                        <span className="status-badge status-error">
                          {error.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {/* Algorithm Stats */}
              {queueData.metrics.algorithmStats.length > 0 && (
                <div className="card p-4">
                  <h3 className="text-sm font-semibold text-secondary mb-3">Jobs by Algorithm (7 days)</h3>
                  <div className="space-y-2">
                    {queueData.metrics.algorithmStats.slice(0, 10).map((algo, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm text-secondary truncate flex-1" title={algo.name}>
                          {algo.algorithm}
                        </span>
                        <span className="status-badge status-pending ml-2">
                          {algo.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Organization Stats */}
              {queueData.metrics.orgStats.length > 0 && (
                <div className="card p-4">
                  <h3 className="text-sm font-semibold text-secondary mb-3">Jobs by Organization (7 days)</h3>
                  <div className="space-y-2">
                    {queueData.metrics.orgStats.map((item, idx) => (
                      <div key={idx} className="flex justify-between items-center">
                        <span className="text-sm text-secondary truncate flex-1" title={item.org}>
                          {item.org}
                        </span>
                        <span className="status-badge status-pending ml-2">
                          {item.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Job Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Never Started Jobs */}
            {queueData.queues.neverStarted.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-2 text-primary">Never Started ({queueData.queues.neverStarted.length})</h3>
                <div className="card overflow-hidden">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="px-3 py-2">Object ID</th>
                        <th className="px-3 py-2">Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queueData.queues.neverStarted.map((job) => (
                        <tr key={job.id}>
                          <td className="px-3 py-2 text-sm">
                            {job.objectId || job.id.slice(0, 8)}
                            {job.isDebugRequest && <span className="ml-1 status-badge status-neutral">Test</span>}
                          </td>
                          <td className="px-3 py-2 text-sm text-muted">{getTimeDiff(job.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Stuck Jobs */}
            {queueData.queues.stuckJobs.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-2 text-primary">Stuck Jobs ({queueData.queues.stuckJobs.length})</h3>
                <div className="card overflow-hidden">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="px-3 py-2">Object ID</th>
                        <th className="px-3 py-2">Started</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queueData.queues.stuckJobs.map((job) => (
                        <tr key={job.id}>
                          <td className="px-3 py-2 text-sm">
                            {job.objectId || job.id.slice(0, 8)}
                            {job.isDebugRequest && <span className="ml-1 status-badge status-neutral">Test</span>}
                          </td>
                          <td className="px-3 py-2 text-sm text-muted">
                            {job.processStartedAt ? getTimeDiff(job.processStartedAt) : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Currently Processing */}
            {queueData.queues.processing.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-2 text-primary">Currently Processing ({queueData.queues.processing.length})</h3>
                <div className="card overflow-hidden">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="px-3 py-2">Object ID</th>
                        <th className="px-3 py-2">Started</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queueData.queues.processing.map((job) => (
                        <tr key={job.id}>
                          <td className="px-3 py-2 text-sm">
                            {job.objectId || job.id.slice(0, 8)}
                            {job.isDebugRequest && <span className="ml-1 status-badge status-neutral">Test</span>}
                          </td>
                          <td className="px-3 py-2 text-sm text-muted">
                            {job.processStartedAt ? getTimeDiff(job.processStartedAt) : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Recently Completed */}
            {queueData.queues.recentlyCompleted.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold mb-2 text-primary">Recently Completed — 7 days ({queueData.queues.recentlyCompleted.length})</h3>
                <div className="card overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="px-3 py-2">Object ID</th>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Organization</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Completed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queueData.queues.recentlyCompleted.map((job) => (
                        <tr
                          key={job.id}
                          className="cursor-pointer"
                          onClick={() => router.push(`/design-jobs/${job.id}`)}
                          title="View design job details"
                        >
                          <td className="px-3 py-2 text-sm">
                            <Link
                              href={`/design-jobs/${job.id}`}
                              className="text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]"
                              onClick={clickEvent => clickEvent.stopPropagation()}
                            >
                              {job.objectId || job.id.slice(0, 8)}
                              {job.isDebugRequest && <span className="ml-1 status-badge status-neutral">Test</span>}
                            </Link>
                          </td>
                          <td className="px-3 py-2 text-sm text-secondary">
                            {job.creator?.name || job.creator?.email || 'Unknown'}
                          </td>
                          <td className="px-3 py-2 text-sm text-secondary">
                            {job.owningOrganization?.name ?? '—'}
                          </td>
                          <td className="px-3 py-2 text-sm">
                            <span className={`status-badge ${job.isProcessSuccessful ? 'status-success' : 'status-error'}`}>
                              {job.isProcessSuccessful ? 'Success' : 'Failed'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-sm text-muted">
                            {job.processCompletedAt ? getCompletedTimeDiff(job.processCompletedAt) : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 text-sm text-muted">
            Last updated: {formatTimestamp(queueData.timestamp)}
            <button 
              onClick={fetchQueueStatus}
              className="btn-primary ml-4 px-3 py-1"
              data-testid="refresh-btn"
            >
              Refresh Now
            </button>
          </div>
        </>
      )}

      {/* More-Info Form Submissions */}
      <div className="mb-6 mt-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-semibold text-primary">More-Info Requests <span className="text-sm font-normal text-muted">(last 30 days)</span></h2>
          <button onClick={handleDownloadMoreInfoCsv} className="btn-primary px-4 py-2 text-sm">
            Download All (CSV)
          </button>
        </div>
        <div className="card p-4">
          {moreInfoRequests.length === 0 ? (
            <p className="text-sm text-muted text-center py-4">No submissions in the last 30 days.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Email</th>
                    <th className="px-3 py-2">Organization</th>
                    <th className="px-3 py-2">Location</th>
                    <th className="px-3 py-2">Submitted</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {moreInfoRequests.map((row) => (
                    <React.Fragment key={row.id}>
                      <tr>
                        <td className="px-3 py-2 text-sm font-medium text-primary">{row.name}</td>
                        <td className="px-3 py-2 text-sm text-secondary">{row.email}</td>
                        <td className="px-3 py-2 text-sm text-secondary">{row.data.organization}</td>
                        <td className="px-3 py-2 text-sm text-secondary">{row.data.city}, {row.data.stateProvince}, {row.data.country}</td>
                        <td className="px-3 py-2 text-sm text-secondary whitespace-nowrap">{formatTimestamp(row.createdAt)}</td>
                        <td className="px-3 py-2">
                          <button
                            onClick={() => setMoreInfoExpanded(moreInfoExpanded === row.id ? null : row.id)}
                            className="text-xs text-[var(--accent-blue)] hover:underline"
                          >
                            {moreInfoExpanded === row.id ? 'Hide' : 'Details'}
                          </button>
                        </td>
                      </tr>
                      {moreInfoExpanded === row.id && (
                        <tr>
                          <td colSpan={6} className="px-4 py-3 bg-[var(--surface-secondary)] text-sm text-secondary">
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              <div><span className="text-muted">Specialty:</span> {row.data.medicalSpecialty}</div>
                              {row.data.phone && <div><span className="text-muted">Phone:</span> {row.data.phone}</div>}
                              <div><span className="text-muted">Waitlist:</span> {row.data.interestedWaitlist ? 'Yes' : 'No'}</div>
                              <div><span className="text-muted">Info:</span> {row.data.interestedInfo ? 'Yes' : 'No'}</div>
                              <div><span className="text-muted">Updates:</span> {row.data.interestedUpdates ? 'Yes' : 'No'}</div>
                            </div>
                            {row.data.notes && (
                              <div className="mt-2 pt-2 border-t border-[var(--border)]">
                                <span className="text-muted">Notes:</span> {row.data.notes}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Daily Digest */}
      <div className="mb-6 mt-6">
        <h2 className="text-xl font-semibold mb-3 text-primary">Daily Digest</h2>
        <div className="card p-4 flex items-center gap-4 flex-wrap">
          <button
            onClick={handleSendDigestNow}
            disabled={digestSending}
            className="btn-primary px-4 py-2 text-sm disabled:opacity-50"
          >
            {digestSending ? 'Sending...' : 'Send Daily Digest Now'}
          </button>
          {digestResult && (
            <span className="text-sm text-secondary">{digestResult}</span>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
