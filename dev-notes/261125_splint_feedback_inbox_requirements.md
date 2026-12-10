# Splint Feedback Inbox and Email

Extends the [Splint Design Survey](./261120_design_survey_requirements.md); it does not change the survey questions, System Admin review, or **Review Print**.

## Goal

Give users one place to provide feedback on splint design jobs they started. Send a short email when there are new jobs to review, at the frequency each user chooses.

## Feedback Inbox

- Replace the direct survey link with **User menu > Splint Feedback Inbox**. Keep the existing survey link on the design job page. Email links open the inbox after sign-in.
- Show the signed-in user's eligible jobs in their current organization, newest creation first. Each row shows **Object ID**, **Splint Type**, **Created** date, and **Print Queue Label**. Show the revision for refits, which do not reopen answered or archived jobs.
- Keep sticky headers on desktop and compact, two-line rows on mobile. Put **Feedback** first on pending rows; it opens the survey with editable design and Object ID prefilled. The **Object ID** links to the job (use **Open job** if missing). **Archive** remains separate. Opening a job or unfinished survey does not dismiss it.
- Center **General Feedback** above the inbox to open a blank survey with **No Design - General System Feedback** selected. General responses have no design association and appear alongside design-specific responses in admin review. Keep the autosaving email selector and **Archive this page**, which asks for confirmation and leaves other pages untouched. Restoring an item from **Archived** keeps it in the inbox until answered or manually archived again.
- After a successful job-linked submission, clear the creator's inbox item. Track the originating job separately from the editable survey fields; do not infer completion by matching Object ID. Blank surveys do not clear any inbox item. Use the same behavior when the survey is started from the design job page.
- Auto-archive pending jobs three days after their applicable digest cutoff, or three days after creation when no digest applies. This is a single code constant, not an organization setting. Use the current preference and do not depend on provider delivery. The Print Queue's separate auto-archive is unchanged.

## Email eligibility and frequency

Use **design job creation**, including jobs that fail or are still processing. Only include splint jobs the recipient created and can still access. Exclude tools, internal test jobs, and disabled jobs.

| Frequency | Delivery |
| --- | --- |
| Daily (default) | Weekdays at 4 p.m. Pacific, covering jobs created in the preceding 24 hours. No Monday catch-up for Friday evening or Saturday. |
| Weekly | Friday at 4 p.m. Pacific, covering jobs created since the previous Friday cutoff. |
| Every job | One email per eligible job, normally picked up on the next hourly run. |
| Never email | No reminder email; the inbox remains available. |

- Use `America/Los_Angeles` for digest cutoffs and include the start but exclude the end of each creation window. Reset all existing users to Daily once in the migration. Skip pre-launch, archived, answered, and already-notified jobs, and skip empty digests.

## Scheduling and resource use

- Keep reminders out of design processing. Use one authenticated Vercel cron hourly (24 calls per day). Check **Every job** and due retries each tick. At 4 p.m. Pacific, queue the whole digest window in one transaction; allow the 5 p.m. tick to recover a missed window. Send in paced, bounded batches and expire digests that have not been attempted within 12 hours of queueing.
- Run auto-archive independently after reminders at 5 p.m. Pacific, even when email is disabled. Process oldest eligible jobs first, up to 750 per sweep, and leave the remainder for the next day.
- Start from indexed job creation times and join creator preferences and inbox status in the database. Read only the fields needed for email and use bounded batches.
- Persist job IDs and a stable provider idempotency key before sending. Claim work atomically, recheck preferences and eligibility before sending, and call the [email provider](../src/lib/email.ts) outside the transaction. Back off transient failures, treat skipped sends as unsent, and surface unresolved failures without logging labels or answers.
- Monitor runtime, delivery lag, and retries.
- Deployment: apply the inbox migration first. Email stays disabled until `FEEDBACK_REMINDERS_START_AT` is set to an ISO timestamp with an explicit UTC offset. Set it to the intended launch time, and configure `NEXTAUTH_URL`, `CRON_SECRET`, and `RESEND_API_KEY`. Only verified email addresses are eligible.

## Draft email

**Subject:** Feedback on 3 recent splint designs

You have 3 splint designs ready for feedback. Tell us how they fit, how they printed, or what we could improve.

| Object ID | Splint Type | Created |
| --- | --- | --- |
| AB12 | Relative Motion | Nov 22 |
| CD34 | Infinity Flex | Nov 20 |
| EF56 | STAX Splint | Nov 18 |

**[Open Splint Feedback Inbox]**

Use the same template for all frequencies, with singular wording for one job. The button opens the authenticated inbox, where users can manage email frequency. Keep the free-text Print Queue Label in the signed-in inbox only.

## Acceptance checks

- Regular users see only their own eligible jobs and cannot open, archive, or act on another user's inbox item by changing a URL or request.
- Blank and prefilled surveys both work. Only a successful job-linked save clears the matching item; archiving clears it without creating a response. Neither action changes the design or print queue.
- All four preferences persist. Empty intervals and **Never email** send nothing. A retry or frequency change does not send the same job twice.
- Email dates and counts match the creation interval. The inbox link returns users to the inbox after sign-in, and email does not contain Print Queue Labels, measurements, or survey answers.
- Auto-archive respects the current preference's grace period, and a restored job stays visible through later sweeps.
