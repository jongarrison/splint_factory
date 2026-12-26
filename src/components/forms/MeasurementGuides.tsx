'use client';

import Image from 'next/image';
import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { resolveMeasurementGuide, type MeasurementGuides } from '@/designs/measurement-guides';

interface GuideState {
  guides: MeasurementGuides;
  values: Record<string, unknown>;
  allOpen: boolean;
  overrides: Record<string, boolean>;
  toggle: (key: string, open: boolean) => void;
}

const GuideContext = createContext<GuideState | null>(null);

export function MeasurementGuideProvider({ guides, values, fields, children }: {
  guides?: MeasurementGuides;
  values: Record<string, unknown>;
  fields?: string[];
  children: (allOpen: boolean) => ReactNode;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const hasGuides = guides && (fields ?? Object.keys(guides))
    .some(field => resolveMeasurementGuide(guides[field], values));

  const anyOpen = allOpen || Object.values(overrides).some(Boolean);

  return (
    <GuideContext.Provider value={guides ? {
      guides,
      values,
      allOpen,
      overrides,
      toggle: (key, open) => setOverrides(previous => ({ ...previous, [key]: open })),
    } : null}>
      {hasGuides && (
        <div className="flex flex-wrap gap-x-4">
          {(!allOpen || Object.values(overrides).includes(false)) && (
            <button type="button" className="min-h-11 text-sm font-medium text-link underline"
              onClick={() => { setOverrides({}); setAllOpen(true); }}>
              Show all measurement guides
            </button>
          )}
          {anyOpen && (
            <button type="button" className="min-h-11 text-sm font-medium text-link underline"
              onClick={() => { setOverrides({}); setAllOpen(false); }}>
              Hide all measurement guides
            </button>
          )}
        </div>
      )}
      {children(allOpen)}
    </GuideContext.Provider>
  );
}

export function FieldMeasurementGuide({ field, label, instance = field, heading, children }: {
  field?: string;
  label: string;
  instance?: string;
  heading?: ReactNode;
  children?: ReactNode;
}) {
  const state = useContext(GuideContext);
  const panelId = useId();
  const guide = state && field && resolveMeasurementGuide(state.guides[field], state.values);
  if (!state || !guide || instance === undefined) return <>{heading}{children}</>;
  const open = state.overrides[instance] ?? state.allOpen;
  const action = `${open ? 'Hide' : 'Show'} measurement guide`;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        {heading}
        <button type="button"
          className={`ms-auto inline-flex size-11 shrink-0 items-center justify-center rounded-md text-link hover:bg-[var(--surface-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${open ? 'bg-[var(--surface-secondary)]' : ''}`}
          aria-expanded={open} aria-controls={panelId}
          aria-label={`${action}: ${label}`} title={action}
          onClick={() => state.toggle(instance, !open)}>
          {/* Pictogrammers Material Design Icons: tape-measure (Apache-2.0). */}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M9,5A7,7 0 0,1 16,12H17V15H16V19H9A7,7 0 0,1 2,12A7,7 0 0,1 9,5M9,8A4,4 0 0,0 5,12A4,4 0 0,0 9,16A4,4 0 0,0 13,12A4,4 0 0,0 9,8M17,17H22V19L22,21H20V19H17V17Z" />
          </svg>
        </button>
      </div>
      {children}
      <div id={panelId} hidden={!open}>
        {open && (
          <Image
            src={`/designs/measurement-guides/${guide.id}.webp`}
            alt={guide.alt}
            width={800}
            height={600}
            className="h-auto w-full max-w-xl rounded-lg"
            unoptimized
          />
        )}
      </div>
    </>
  );
}
