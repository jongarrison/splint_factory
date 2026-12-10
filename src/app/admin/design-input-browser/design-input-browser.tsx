'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  distribution, filterByOutcomes, filterByRanges, outcomeLabels, outcomeStates,
  type BrowserRow, type InputColumn, type NumericBin, type Outcome, type OutcomeKey,
} from './browser-data';

const PAGE_SIZE = 50;
const outcomeFields = Object.keys(outcomeLabels) as OutcomeKey[];
const outcomeOptions = Object.keys(outcomeStates) as Outcome[];
const numberFormat = new Intl.NumberFormat('en', { maximumSignificantDigits: 6 });

function binLabel(bin: NumericBin) {
  const min = numberFormat.format(bin.min);
  if (bin.min === bin.max) return min;
  return `${min} to ${bin.inclusiveMax ? '' : '<'}${numberFormat.format(bin.max)}`;
}

export default function DesignInputBrowser({
  design, designs, columns, rows,
}: {
  design: string;
  designs: { slug: string; name: string }[];
  columns: InputColumn[];
  rows: BrowserRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [outcomes, setOutcomes] = useState<Partial<Record<OutcomeKey, Outcome>>>({});
  const [ranges, setRanges] = useState<Record<string, NumericBin>>({});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const outcomeRows = useMemo(() => filterByOutcomes(rows, outcomes), [rows, outcomes]);
  const histograms = useMemo(() => columns.flatMap(column => {
    const stats = distribution(outcomeRows, column.name);
    return stats ? [{ column, ...stats }] : [];
  }), [columns, outcomeRows]);
  const matches = useMemo(() => filterByRanges(outcomeRows, ranges), [outcomeRows, ranges]);
  const hasStructured = rows.some(row => row.structured.length > 0 || row.unreadable);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedIds = [...selected].join('\n');

  function changeOutcome(key: OutcomeKey, value: string) {
    const next = { ...outcomes };
    const selectedOutcome = outcomeOptions.find(option => option === value);
    if (selectedOutcome) next[key] = selectedOutcome;
    else delete next[key];
    setOutcomes(next);
    setRanges({});
    setPage(1);
  }

  function changeRange(name: string, bin?: NumericBin) {
    setRanges(previous => {
      const next = { ...previous };
      if (bin && previous[name] !== bin) next[name] = bin;
      else delete next[name];
      return next;
    });
    setPage(1);
  }

  function toggleId(id: string) {
    setSelected(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setCopyState('idle');
  }

  async function copyIds() {
    try {
      await navigator.clipboard.writeText(selectedIds);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <div className="space-y-4">
      <div className="card space-y-3 p-4">
        <label className="block max-w-xs text-sm">
          Design
          <select
            className="input-field mt-1 w-full"
            value={design}
            disabled={pending}
            onChange={event => {
              const slug = event.target.value;
              startTransition(() => router.push(`/admin/design-input-browser?design=${encodeURIComponent(slug)}`));
            }}
          >
            {designs.map(option => <option key={option.slug} value={option.slug}>{option.name}</option>)}
          </select>
        </label>
        {pending && <p role="status">Loading design inputs...</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {outcomeFields.map(key => (
            <label key={key} className="text-sm">
              {outcomeLabels[key]}
              <select
                className="input-field mt-1 w-full"
                value={outcomes[key] ?? ''}
                onChange={event => changeOutcome(key, event.target.value)}
              >
                <option value="">Any</option>
                {outcomeOptions.map(option => (
                  <option key={option} value={option}>{outcomeStates[option]}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>

      {histograms.length > 0 && (
        <section className="space-y-2" aria-label="Numeric input distributions">
          <p className="text-sm text-secondary">
            Click a bin to filter. Charts include all rows matching the outcome filters.
            Changing an outcome filter clears the bin filters.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {histograms.map(({ column, median, bins, count }) => {
              const maxCount = Math.max(...bins.map(bin => bin.count));
              const active = Object.hasOwn(ranges, column.name) ? ranges[column.name] : undefined;
              return (
                <div key={column.name} className="card min-w-0 space-y-1 p-3 text-sm">
                  <h2 className="font-medium" title={column.name}>{column.label}</h2>
                  <p className="text-xs text-secondary">Median: {numberFormat.format(median)} ({count} values)</p>
                  <div className="flex gap-px">
                    {bins.map(bin => {
                      const label = `${column.label}: ${binLabel(bin)} (${bin.count} rows)`;
                      return (
                        <button
                          key={bin.min}
                          type="button"
                          title={label}
                          aria-label={label}
                          aria-pressed={active === bin}
                          className="flex h-12 min-w-0 flex-1 items-end rounded-sm bg-[var(--surface-secondary)] outline-offset-2 enabled:cursor-pointer"
                          disabled={!bin.count}
                          onClick={() => changeRange(column.name, bin)}
                        >
                          <span
                            className={`w-full rounded-t-sm ${active === bin ? 'bg-[var(--accent-purple)]' : 'bg-[var(--accent-blue)]'}`}
                            style={{ height: bin.count ? `${Math.max(6, bin.count / maxCount * 100)}%` : 0 }}
                          />
                        </button>
                      );
                    })}
                  </div>
                  {active && (
                    <button type="button" onClick={() => changeRange(column.name)} className="text-link text-xs">
                      Clear bin: {binLabel(active)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <p aria-live="polite" className="font-medium">{matches.length} of {rows.length} rows</p>
        <button type="button" className="btn-secondary px-2 py-1" onClick={() => {
          setOutcomes({});
          setRanges({});
          setPage(1);
        }} disabled={!Object.keys(outcomes).length && !Object.keys(ranges).length}>Clear filters</button>
        <p aria-live="polite">{selected.size} selected</p>
        <button type="button" className="btn-primary px-2 py-1" onClick={copyIds} disabled={!selected.size}>
          Copy selected IDs
        </button>
        {selected.size > 0 && (
          <button type="button" className="text-link" onClick={() => {
            setSelected(new Set());
            setCopyState('idle');
          }}>Clear selection</button>
        )}
        {copyState === 'copied' && <p role="status">Copied.</p>}
      </div>
      {copyState === 'failed' && (
        <label className="block text-sm">
          Could not access the clipboard. Copy these IDs manually:
          <textarea className="input-field mt-1 w-full" rows={3} readOnly value={selectedIds} />
        </label>
      )}

      {visible.length ? (
        <div className="card overflow-x-auto" role="region" aria-label="Design inputs table" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)]">
              <tr className="align-bottom">
                <th scope="col" className="sticky left-0 z-10 min-w-28 bg-[var(--surface)] p-3 shadow-sm">Object ID</th>
                {columns.map(column => (
                  <th key={column.name} scope="col" className="min-w-28 p-3" title={column.name}>{column.label}</th>
                ))}
                {hasStructured && <th scope="col" className="min-w-52 p-3">Structured inputs</th>}
                {outcomeFields.map(key => <th key={key} scope="col" className="min-w-24 p-3">{outcomeLabels[key]}</th>)}
              </tr>
            </thead>
            <tbody>
              {visible.map(row => (
                <tr key={row.objectId} className="border-b border-[var(--border)] align-top last:border-b-0">
                  <th scope="row" className="sticky left-0 z-10 bg-[var(--surface)] p-3 shadow-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selected.has(row.objectId)}
                        onChange={() => toggleId(row.objectId)}
                        aria-label={`Select ${row.objectId}`}
                      />
                      <code>{row.objectId}</code>
                    </label>
                  </th>
                  {columns.map(({ name }) => (
                    <td key={name} className="p-3 tabular-nums">
                      {!Object.hasOwn(row.values, name) ? '-' : String(row.values[name])}
                    </td>
                  ))}
                  {hasStructured && (
                    <td className="p-3">
                      {row.unreadable ? 'Unreadable input' : row.structured.length ? (
                        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-xs">{row.structured.join('\n')}</pre>
                      ) : '-'}
                    </td>
                  )}
                  {outcomeFields.map(key => (
                    <td key={key} className={`whitespace-nowrap p-3 ${row.outcomes[key] === 'recorded' ? 'font-semibold' : 'text-secondary'}`}>
                      {outcomeStates[row.outcomes[key]]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card p-4">No object IDs match these filters.</p>}

      {pageCount > 1 && (
        <nav aria-label="Design input pages" className="flex items-center gap-3 text-sm">
          <button type="button" className="btn-secondary px-2 py-1" disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}>Previous</button>
          <p>Page {currentPage} of {pageCount}</p>
          <button type="button" className="btn-secondary px-2 py-1" disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}
