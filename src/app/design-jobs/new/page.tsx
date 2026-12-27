'use client';

import { useState, useEffect, useRef, Suspense, type SetStateAction } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import Header from '@/components/navigation/Header';
import ValidationSummary from '@/components/forms/ValidationSummary';
import { FieldMeasurementGuide, MeasurementGuideProvider } from '@/components/forms/MeasurementGuides';
import { useFormValidation, fieldErrorClass, type FieldErrors } from '@/lib/formValidation';
import { getDesignHintsFn } from '@/designs/hints-registry';
import { getDesignCustomForm } from '@/designs/custom-form-registry';
import { extendBandDefaults, getExtendBandPositionErrors, hasAdjustableBandPositions } from '@/designs/extend-band-positions';
import type { DesignHint } from '@/designs/types';
import { resolveMeasurementGuide, type MeasurementGuides } from '@/designs/measurement-guides';
import { matchesCheckbox, type InputParameter } from '@/types/design-input-parameter';
import { trackEvent } from '@/lib/analytics';
import flex2Definition from '@/designs/infinity-flex-2/definition.json';

const batchSlug = 'infinity-flex-2-batch';
const batchLabelPattern = /^(?=.*[A-Z0-9])[A-Z0-9-]{1,4}$/;
type BatchDraft = { label: string; hand?: string; finger?: string; inputs: Record<string, any> };
const blankSplint = (): BatchDraft => ({ label: '', inputs: {} });

interface Design {
  id: string;
  name: string;
  algorithmName: string;
  slug: string;
  inputParameters: InputParameter[];
  hasMeasurementImage: boolean;
  hasWornOverview: boolean;
  hasClinicalGuide: boolean;
  measurementGuides?: MeasurementGuides;
}

function CreateGeometryJobPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const templateId = searchParams.get('template');
  const refitId = searchParams.get('refit');
  const designId = searchParams.get('designId');
  const sourceJobId = refitId || templateId;
  
  const [geometries, setGeometries] = useState<Design[]>([]);
  const [selectedDesign, setSelectedDesign] = useState<Design | null>(null);
  const [parameterSchema, setParameterSchema] = useState<InputParameter[]>([]);
  const [singleDraft, setSingleDraft] = useState<Record<string, any>>({});
  const [batch, setBatch] = useState<BatchDraft[]>(() => [blankSplint(), blankSplint()]);
  const [batchIndex, setBatchIndex] = useState(0);
  const isBatch = selectedDesign?.slug === batchSlug;
  const designSlug = isBatch ? 'infinity-flex-2' : selectedDesign?.slug;
  const measurementGuides: MeasurementGuides | undefined = isBatch ? flex2Definition.measurementGuides : selectedDesign?.measurementGuides;
  const overviewDesign = isBatch ? geometries.find(design => design.slug === designSlug) ?? selectedDesign : selectedDesign;
  const draftValues = isBatch ? batch[batchIndex].inputs : singleDraft;
  const setParameterValues = (update: SetStateAction<Record<string, any>>) => {
    if (!isBatch) return setSingleDraft(update);
    setBatch(previous => previous.map((splint, index) => index === batchIndex
      ? { ...splint, inputs: typeof update === 'function' ? update(splint.inputs) : update }
      : splint));
  };
  const bandDefaults: Record<string, { source: string; fraction: number }> =
    hasAdjustableBandPositions(designSlug) ? extendBandDefaults : {};
  const withDefaults = (draft: Record<string, any>) => {
    const values = { ...draft };
    for (const param of parameterSchema) {
      if ((param.InputType === 'Float' || param.InputType === 'Integer') &&
          param.NumberDefault !== undefined && values[param.InputName] === undefined) {
        values[param.InputName] = param.NumberDefault;
      }
    }
    for (const [field, { source, fraction }] of Object.entries(bandDefaults)) {
      const length = Number(draft[source]);
      if (draft[field] === undefined && Number.isFinite(length) && length > 0) {
        values[field] = Number((length * (designSlug === 'infinity-flex-2' ? 0.5 : fraction)).toPrecision(12));
      }
    }
    return values;
  };
  const parameterValues = withDefaults(draftValues);
  const isActive = (param: InputParameter, values = parameterValues) =>
    matchesCheckbox(param.ui?.visibleWhen, values) && matchesCheckbox(param.ui?.enabledWhen, values);
  const getLabel = (param: InputParameter, values = parameterValues) => {
    const alternate = param.ui?.alternateLabel;
    return alternate && matchesCheckbox(alternate.when, values) ? alternate.text : param.InputDescription;
  };
  const [jobLabel, setJobLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeHints, setActiveHints] = useState<DesignHint[]>([]);
  // Keep the processor's slit field until the updated Infinity Flex generator is ready.
  const disableInfinityFlexSlit = !refitId && selectedDesign?.slug === 'infinity-flex';
  // Validity reported by a design's bespoke form (only used when one is rendered).
  const [customFormValid, setCustomFormValid] = useState(false);
  const hasTrackedFormOpenRef = useRef(false);
  // Scroll target for failed-submit feedback — top of the form card,
  // so the summary alert lands well within view on mobile.
  const formCardRef = useRef<HTMLDivElement | null>(null);
  const validation = useFormValidation({ scrollTargetRef: formCardRef });

  useEffect(() => {
    if (status === 'loading') return;
    
    if (!session?.user) {
      router.push('/login');
      return;
    }

    // A design or source job is required; these come from the design menu or job detail page.
    if (!designId && !sourceJobId) {
      router.push('/design-menu');
      return;
    }

    // Extend the geo processor's keep-warm lease so Rhino is hot by the time
    // the user submits. Fire-and-forget; failures don't block the page.
    fetch('/api/design-processing/keep-warm', { method: 'POST' }).catch(() => {});

    fetchGeometries();
  }, [session, status, router, designId, sourceJobId]);

  // Load the source job for copy or refit mode.
  useEffect(() => {
    if (sourceJobId && geometries.length > 0 && !selectedDesign) {
      loadSourceJob(sourceJobId);
    }
  }, [sourceJobId, geometries]);

  // Pre-select design if designId param is present
  useEffect(() => {
    if (designId && geometries.length > 0 && !selectedDesign) {
      handleGeometryChange(designId);
    }
  }, [designId, geometries]);

  useEffect(() => {
    if (hasTrackedFormOpenRef.current) return;
    if (status !== 'authenticated') return;

    hasTrackedFormOpenRef.current = true;
    trackEvent('design_job_form_viewed', {
      has_design_id: Boolean(designId),
      from_template: Boolean(templateId),
      is_refit: Boolean(refitId),
    });
  }, [status, designId, templateId, refitId]);

  const loadSourceJob = async (jobId: string) => {
    try {
      const response = await fetch(`/api/design-jobs/${jobId}`);
      if (!response.ok) throw new Error('Failed to fetch template job');
      
      const templateJob = await response.json();
      const design = geometries.find(g => g.id === templateJob.designId);
      
      if (design) {
        setSelectedDesign(design);
        setParameterSchema(design.slug === batchSlug ? flex2Definition.inputParameters as InputParameter[] : design.inputParameters);
        
        // Parse and set parameter values from template
        const templateParams = JSON.parse(templateJob.inputParameters);
        for (const param of design.inputParameters) {
          const source = param.ui?.restoreCheckedFrom;
          if (param.InputType === 'Boolean' && param.ui?.uiOnly && source) {
            templateParams[param.InputName] = Object.hasOwn(templateParams, source);
          }
        }
        if (design.slug === batchSlug) {
          setBatch(templateParams.splints);
          setBatchIndex(0);
        } else {
          setSingleDraft(templateParams);
        }
        if (refitId) setJobLabel(templateJob.jobLabel || '');
      }
    } catch (err) {
      console.error('Failed to load source job:', err);
      if (refitId) setError('Failed to load the design job for refitting.');
    }
  };

  const fetchGeometries = async () => {
    try {
      const response = await fetch('/api/designs?includeSchema=true');
      if (!response.ok) {
        throw new Error('Failed to fetch designs');
      }
      const data = await response.json();
      setGeometries(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch designs');
    } finally {
      setLoading(false);
    }
  };

  // Evaluate hints against the given values and update state.
  // Pass merged values directly to avoid waiting on async state updates.
  const evaluateHints = (designId: string, values: Record<string, any>) => {
    const hintsFn = getDesignHintsFn(designId);
    setActiveHints(hintsFn ? hintsFn(values) : []);
  };

  const handleGeometryChange = (geometryId: string) => {
    const design = geometries.find(g => g.id === geometryId);
    setSelectedDesign(design || null);
    setActiveHints([]);
    setCustomFormValid(false);
    setBatch([blankSplint(), blankSplint()]);
    setBatchIndex(0);
    
    if (design) {
      trackEvent('design_selected', {
        source: 'design_job_form',
        design_id: design.id,
        design_slug: design.slug,
      });

      const schema = design.slug === batchSlug ? flex2Definition.inputParameters as InputParameter[] : design.inputParameters;
      setParameterSchema(schema);
      
      // Initialize parameter values as empty (no defaults)
      const initialValues: Record<string, any> = {};
      schema.forEach(param => {
        if (Object.hasOwn(extendBandDefaults, param.InputName) ||
          ((param.InputType === 'Float' || param.InputType === 'Integer') && param.NumberDefault !== undefined)) return;
        initialValues[param.InputName] = param.InputType === 'Boolean' ? false : '';
        });
        setSingleDraft(initialValues);
    } else {
      setParameterSchema([]);
      setSingleDraft({});
    }
  };

  // Clear only the edited field's error so other invalid fields stay highlighted.
  const handleParameterChange = (paramName: string, value: any) => {
    validation.clearError(paramName);
    if (typeof value === 'boolean') {
      const nextValues = { ...parameterValues, [paramName]: value };
      for (const param of parameterSchema) {
        if (isActive(param) && !isActive(param, nextValues)) validation.clearError(param.InputName);
      }
    }
    setParameterValues(prev => ({
      ...prev,
      [paramName]: value
    }));
  };

  // Build a map of all parameter errors at once (first error per field wins).
  // Returning the full map lets the validation hook scroll/highlight everything
  // that needs attention rather than only the first failure.
  const collectParameterErrors = (values = parameterValues): FieldErrors => {
    const errors: FieldErrors = {};
    for (const param of parameterSchema) {
      if (!isActive(param, values) || param.ui?.uiOnly) continue;
      const value = values[param.InputName];
      const label = getLabel(param, values) || param.InputName;

      if (param.InputType === 'Boolean') continue; // false is a valid value

      if (value === undefined || value === null || value === '') {
        errors[param.InputName] = `${label} is required`;
        continue;
      }

      if (param.InputType === 'Float' || param.InputType === 'Integer') {
        const numValue = param.InputType === 'Float' ? parseFloat(value) : parseInt(value);
        const isInt = param.InputType === 'Integer' && Number.isInteger(parseFloat(value));
        if (isNaN(numValue) || (param.InputType === 'Integer' && !isInt)) {
          errors[param.InputName] = `${label} must be a valid ${param.InputType === 'Integer' ? 'integer' : 'number'}`;
          continue;
        }
        if (param.NumberMin !== undefined && numValue < param.NumberMin) {
          errors[param.InputName] = `${label} must be >= ${param.NumberMin}`;
          continue;
        }
        if (param.NumberMax !== undefined && numValue > param.NumberMax) {
          errors[param.InputName] = `${label} must be <= ${param.NumberMax}`;
          continue;
        }
      } else if (param.InputType === 'Text') {
        const strValue = String(value);
        if (param.TextMinLen !== undefined && strValue.length < param.TextMinLen) {
          errors[param.InputName] = `${label} must be at least ${param.TextMinLen} characters`;
          continue;
        }
        if (param.TextMaxLen !== undefined && strValue.length > param.TextMaxLen) {
          errors[param.InputName] = `${label} must be no more than ${param.TextMaxLen} characters`;
          continue;
        }
      }
    }
    if (hasAdjustableBandPositions(designSlug)) {
      return { ...getExtendBandPositionErrors(values), ...errors };
    }
    return errors;
  };

  const batchErrors = (splint: BatchDraft): FieldErrors => ({
    ...(!batchLabelPattern.test(splint.label) ? { __label: 'Enter 1 to 4 letters, digits, or dashes, including at least one letter or digit.' } : {}),
    ...collectParameterErrors(withDefaults(splint.inputs)),
  });
  const serializeParameters = (values: Record<string, any>) => Object.fromEntries(
    parameterSchema.filter(param => isActive(param, values) && !param.ui?.uiOnly).map(param => {
      const value = values[param.InputName];
      return [param.InputName, param.InputType === 'Boolean' ? value === true
        : param.InputType === 'Text' ? value : Number(value)];
    }),
  );
  const navigateBatch = (index: number) => {
    setBatchIndex(index);
    setActiveHints([]);
    validation.runValidation(() => ({}));
    formCardRef.current?.scrollIntoView({ block: 'start' });
  };
  const updateBatchLabel = (field: 'hand' | 'finger' | 'label', value: string) => {
    setBatch(previous => previous.map((splint, index) => {
      if (index !== batchIndex) return splint;
      const updated = { ...splint, [field]: value };
      const oldSuggestion = splint.hand && splint.finger ? splint.hand + splint.finger : '';
      if (field !== 'label' && (!splint.label || splint.label === oldSuggestion) && updated.hand && updated.finger) {
        updated.label = updated.hand + updated.finger;
      }
      return updated;
    }));
    validation.clearError('__label');
  };
  const batchNavigation = () => (
    <nav aria-label="Batch splint navigation" className="flex items-center justify-between gap-2">
      <button type="button" className="btn-neutral px-3 py-2" disabled={batchIndex === 0}
        onClick={() => navigateBatch(batchIndex - 1)}>Previous</button>
      <span aria-live="polite" className="text-sm font-medium">{batchIndex + 1} of {batch.length}</span>
      <button type="button" className="btn-neutral px-3 py-2" disabled={batchIndex === batch.length - 1}
        onClick={() => navigateBatch(batchIndex + 1)}>Next</button>
    </nav>
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Build a single error map covering design selection + every parameter,
    // then hand it to the validation hook which sets state and scrolls on failure.
    const isValid = validation.runValidation(() => {
      const errors: FieldErrors = {};
      if (!selectedDesign) {
        errors.__design = 'Please select a design';
        return errors;
      }
      if (isBatch) {
        const allErrors = batch.map(batchErrors);
        const first = allErrors.findIndex(item => Object.keys(item).length > 0);
        if (first < 0) return {};
        setBatchIndex(first);
        setActiveHints([]);
        return allErrors[first];
      }
      return collectParameterErrors();
    });
    if (!isValid || !selectedDesign) return;

    // Designs with a bespoke form validate themselves; block submit until they report valid.
    const customForm = getDesignCustomForm(selectedDesign.id);
    if (customForm && !customFormValid) {
      setError('Please complete the required fields before submitting.');
      return;
    }

    trackEvent('design_job_create_submitted', {
      design_id: selectedDesign.id,
      parameter_count: parameterSchema.length,
      has_job_label: jobLabel.trim().length > 0,
      is_refit: Boolean(refitId),
    });
    
    setSubmitting(true);
    setError(null);

    let responseStatus = 0;
    
    try {
      const submittedValues = isBatch
        ? { splints: batch.map(({ label, inputs }) => ({ label, inputs: serializeParameters(withDefaults(inputs)) })) }
        : !customForm && parameterSchema.some(param => param.ui) ? serializeParameters(parameterValues) : parameterValues;
      const response = await fetch(refitId ? `/api/design-jobs/${refitId}/refit` : '/api/design-jobs', {
        method: refitId ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          designId: selectedDesign.id,
          inputParameters: JSON.stringify(
            disableInfinityFlexSlit ? { ...submittedValues, include_slit: false } : submittedValues
          ),
          jobLabel: jobLabel.trim() || null,
        }),
      });

      responseStatus = response.status;

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create design job');
      }

      const savedJob = await response.json();
      trackEvent(refitId ? 'design_job_refit_requested' : 'design_job_created', {
        design_id: selectedDesign.id,
        has_job_id: Boolean(savedJob?.job?.id || savedJob?.id),
      });
      
      // Navigate to job details page to track progress
      router.push(`/design-jobs/${refitId || savedJob.id}`);
      
    } catch (err) {
      trackEvent(refitId ? 'design_job_refit_failed' : 'design_job_create_failed', {
        design_id: selectedDesign.id,
        status_code: responseStatus,
      });
      setError(err instanceof Error ? err.message : 'Failed to create design job');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-shell" data-testid="new-design-job-loading">
        <Header />
        <div className="page-content">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--accent-blue)] mx-auto"></div>
            <p className="mt-4 text-secondary">Loading designs...</p>
          </div>
        </div>
      </div>
    );
  }

  // Bespoke form for designs whose parameters do not fit the flat scalar schema.
  const CustomFormComp = selectedDesign ? getDesignCustomForm(selectedDesign.id) : undefined;

  return (
    <div className="page-shell" data-testid="new-design-job-page">
      <Header />

      <div className="page-content">
        <div className="mb-8">
          <div className="flex justify-between items-center">
            <h1 className="page-title">
              {refitId
                ? `Refit ${selectedDesign?.name || 'Design'} Job`
                : selectedDesign ? `New ${selectedDesign.name} Job` : 'Create New Print'}
            </h1>
            <Link
              href={refitId ? `/design-jobs/${refitId}` : '/design-menu'}
              className="btn-neutral px-4 py-2 text-sm"
              data-testid="back-btn"
            >
              &larr; Back to Designs
            </Link>
          </div>
        </div>

        {error && (
          <div className="mb-6 alert-error" data-testid="new-design-job-error">
            {error}
            <button 
              onClick={() => setError(null)}
              className="ml-2 text-error"
              data-testid="dismiss-error-btn"
            >
              &#x2715;
            </button>
          </div>
        )}

        {/* Measurement Helper Image */}
        {selectedDesign && (
          <div className="mb-6 card shadow" data-testid="measurement-guide-card">
            <div className="card-body">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h2 className="text-lg font-medium text-primary">
                  {overviewDesign?.hasWornOverview ? 'Splint overview' : 'Measurement Guide'}
                </h2>
                {selectedDesign.hasClinicalGuide && (
                  <a
                    href={`/designs/${selectedDesign.slug}/clinical-guide`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-link text-sm inline-flex items-center gap-1"
                    data-testid="clinical-guide-link"
                    onClick={() => {
                      trackEvent('clinical_guide_opened', {
                        source: 'new_job_page',
                        design_id: selectedDesign.id,
                        design_slug: selectedDesign.slug,
                      });
                    }}
                  >
                    Clinical Guide &amp; User Instructions
                    <span aria-hidden="true">&#x2197;</span>
                  </a>
                )}
              </div>
              <div className="flex justify-center">
                <div className="relative w-full max-w-3xl">
                  {overviewDesign && (overviewDesign.hasWornOverview || overviewDesign.hasMeasurementImage) ? (
                    <Image
                      src={`/designs/${overviewDesign.slug}/${overviewDesign.hasWornOverview ? 'worn.webp' : 'measurement.png'}`}
                      alt={overviewDesign.hasWornOverview
                        ? `${overviewDesign.name} worn on a finger`
                        : `${overviewDesign.name} measurement guide`}
                      width={800}
                      height={600}
                      className="rounded-lg"
                      style={{ width: '100%', height: 'auto' }}
                      unoptimized
                    />
                  ) : (
                    <div className="w-full aspect-[4/3] bg-[var(--surface-secondary)] rounded-lg flex items-center justify-center border-2 border-dashed border-[var(--border)]">
                      <div className="text-center p-8">
                        <svg 
                          className="mx-auto h-16 w-16 text-[var(--text-muted)] mb-4" 
                          fill="none" 
                          stroke="currentColor" 
                          viewBox="0 0 24 24"
                        >
                          <path 
                            strokeLinecap="round" 
                            strokeLinejoin="round" 
                            strokeWidth={1.5} 
                            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" 
                          />
                        </svg>
                        <p className="text-secondary text-sm">No measurement guide available</p>
                        <p className="text-muted text-xs mt-1">Contact administrator to add measurement image</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div ref={formCardRef} className="card shadow" data-testid="new-design-job-form-card">
          <form onSubmit={handleSubmit} noValidate className="px-6 py-4 space-y-6">
            <ValidationSummary
              errors={validation.errors}
              summaryRef={validation.summaryRef}
              testId="new-design-job-validation-error"
            />

            {/* Design type shown as read-only info (pre-selected via URL) */}
            {selectedDesign && (
              <div>
                <label className="block text-sm font-medium text-secondary">Design Type</label>
                <p className="mt-1 text-sm text-primary font-medium">
                  {selectedDesign.name}
                </p>
              </div>
            )}

            <div>
              <label htmlFor="jobLabel" className="block text-sm font-medium text-secondary" title="Short label that will show in the print queue. Do not include patient data.">
                Print Queue Label (No PII)
              </label>
              <input
                type="text"
                id="jobLabel"
                value={jobLabel}
                onChange={(e) => setJobLabel(e.target.value)}
                maxLength={20}
                className="mt-1 input-field"
                placeholder="Optional label shown in the print queue"
                data-testid="job-label-input"
              />
            </div>

            {isBatch && (
              <div className="space-y-3">
                <label className="block text-sm font-medium">Number of splints
                  <select className="form-input ms-2" value={batch.length} onChange={event => {
                    const count = Number(event.target.value);
                    if (batch.slice(count).some(splint => splint.label || splint.hand || splint.finger || Object.keys(splint.inputs).length) &&
                        !window.confirm('Discard the splints beyond the new batch size?')) return;
                    setBatch(previous => Array.from({ length: count }, (_, index) => previous[index] ?? blankSplint()));
                    navigateBatch(Math.min(batchIndex, count - 1));
                  }}>
                    {Array.from({ length: 17 }, (_, index) => <option key={index + 2}>{index + 2}</option>)}
                  </select>
                </label>
                {batchNavigation()}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="text-sm">Hand
                    <select className="form-input block w-full" value={batch[batchIndex].hand ?? ''}
                      onChange={event => updateBatchLabel('hand', event.target.value)}>
                      <option value="">Select hand</option><option value="L">Left</option><option value="R">Right</option>
                    </select>
                  </label>
                  <label className="text-sm">Finger
                    <select className="form-input block w-full" value={batch[batchIndex].finger ?? ''}
                      onChange={event => updateBatchLabel('finger', event.target.value)}>
                      <option value="">Select finger</option><option value="TH">Thumb</option><option value="IF">Index</option>
                      <option value="MF">Middle</option><option value="RF">Ring</option><option value="SF">Small</option>
                    </select>
                  </label>
                  <label className="text-sm">Splint label *
                    <input className={`form-input block w-full ${fieldErrorClass(validation.errors.__label)}`}
                      value={batch[batchIndex].label} maxLength={4} aria-invalid={!!validation.errors.__label}
                      onChange={event => updateBatchLabel('label', event.target.value.toUpperCase())} />
                  </label>
                </div>
                {batch.some(({ label }, index) => label && batch.findIndex(other => other.label === label) !== index) && (
                  <p role="status" className="text-sm text-secondary">This batch has duplicate splint labels. You can still submit it.</p>
                )}
              </div>
            )}
            <MeasurementGuideProvider
              key={`${selectedDesign?.id}:${isBatch ? batchIndex : ''}`}
              guides={measurementGuides}
              values={parameterValues}
              fields={CustomFormComp ? undefined : parameterSchema
                .filter(param => isActive(param) && !(disableInfinityFlexSlit && param.InputName === 'include_slit'))
                .map(param => param.InputName)}
            >
            {allGuidesOpen => <>
            {selectedDesign && CustomFormComp && (
              <CustomFormComp
                value={parameterValues}
                onChange={setParameterValues}
                onValidChange={setCustomFormValid}
              />
            )}

            {selectedDesign && !CustomFormComp && parameterSchema.length > 0 && (
              <div>
                <h3 className="text-lg font-medium text-primary mb-4">
                  Design Parameters for {selectedDesign.name}
                </h3>
                <div className="grid grid-cols-1 gap-4">
                  {(() => {
                    const groups = new Map<string, InputParameter[]>();
                    const ungrouped: InputParameter[] = [];
                    for (const param of parameterSchema) {
                      if (!matchesCheckbox(param.ui?.visibleWhen, parameterValues)) continue;
                      const group = param.ui?.collapsedGroup;
                      if (!group) {
                        ungrouped.push(param);
                      } else {
                        const fields = groups.get(group);
                        if (fields) fields.push(param);
                        else groups.set(group, [param]);
                      }
                    }
                    const renderParameter = (param: InputParameter) => {
                    if (disableInfinityFlexSlit && param.InputName === 'include_slit') return null;

                    const fieldError = validation.errors[param.InputName];
                    const errClass = fieldErrorClass(fieldError);
                    const inactive = !isActive(param);
                    const label = getLabel(param);
                    const hasBandDefault = Object.hasOwn(bandDefaults, param.InputName);
                    return (
                    <div key={param.InputName} className={hasBandDefault && !param.ui?.collapsedGroup ? 'ps-3' : undefined}>
                      <FieldMeasurementGuide field={inactive ? undefined : param.InputName} label={label}
                        heading={param.InputType !== 'Boolean' && (
                        <label htmlFor={param.InputName} className="block text-sm font-medium text-secondary">
                          {label}{!inactive && ' *'}
                        </label>
                      )}>
                      {param.InputType === 'Float' ? (
                        <input
                          type="number"
                          step="any"
                          min={param.NumberMin}
                          max={param.NumberMax}
                          id={param.InputName}
                          disabled={inactive}
                          value={parameterValues[param.InputName] ?? ''}
                          onChange={(e) => handleParameterChange(param.InputName, e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          onBlur={(e) => {
                            const val = e.target.value;
                            const numVal = parseFloat(val);
                            if (val !== '' && !isNaN(numVal) &&
                                (!hasBandDefault || draftValues[param.InputName] !== undefined)) {
                              handleParameterChange(param.InputName, numVal);
                            }
                            if (selectedDesign) {
                              evaluateHints(selectedDesign.id, { ...parameterValues, [param.InputName]: !isNaN(numVal) ? numVal : val });
                            }
                          }}
                          className={`mt-1 input-field ${errClass}`}
                          aria-invalid={!!fieldError}
                        />
                      ) : param.InputType === 'Integer' ? (
                        <input
                          type="number"
                          step="1"
                          min={param.NumberMin}
                          max={param.NumberMax}
                          id={param.InputName}
                          disabled={inactive}
                          value={parameterValues[param.InputName] ?? ''}
                          onChange={(e) => handleParameterChange(param.InputName, e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          onBlur={(e) => {
                            const val = e.target.value;
                            const numVal = parseInt(val);
                            if (val !== '' && !isNaN(numVal)) {
                              handleParameterChange(param.InputName, numVal);
                            }
                            if (selectedDesign) {
                              evaluateHints(selectedDesign.id, { ...parameterValues, [param.InputName]: !isNaN(numVal) ? numVal : val });
                            }
                          }}
                          className={`mt-1 input-field ${errClass}`}
                          aria-invalid={!!fieldError}
                        />
                      ) : param.InputType === 'Boolean' ? (
                        <label htmlFor={param.InputName} className="mt-2 inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            id={param.InputName}
                            disabled={inactive}
                            checked={!!parameterValues[param.InputName]}
                            onChange={(e) => handleParameterChange(param.InputName, e.target.checked)}
                            className="h-5 w-5 rounded border-[var(--border)] accent-[var(--accent-blue)]"
                          />
                          <span className="text-sm text-secondary">{label}</span>
                        </label>
                      ) : (
                        <input
                          type="text"
                          id={param.InputName}
                          disabled={inactive}
                          value={parameterValues[param.InputName] || ''}
                          onChange={(e) => handleParameterChange(param.InputName, e.target.value)}
                          className={`mt-1 input-field ${errClass}`}
                          aria-invalid={!!fieldError}
                        />
                      )}
                      {hasBandDefault && draftValues[param.InputName] !== undefined && (
                        <button type="button" className="mt-1 text-sm text-secondary underline"
                          onClick={() => handleParameterChange(param.InputName, undefined)}>
                          Reset to calculated value
                        </button>
                      )}
                      {fieldError && (
                        <p className="mt-1 text-xs text-[var(--accent-red)]" data-testid={`field-error-${param.InputName}`}>
                          {fieldError}
                        </p>
                      )}
                      {activeHints
                        .filter(h => h.targetParameter === param.InputName)
                        .map((hint, i) => (
                          <p key={i} className="mt-1 text-xs text-[var(--accent-yellow)]" data-testid={`hint-${param.InputName}`}>
                            {hint.message}
                          </p>
                        ))}
                      {(param.InputType === 'Float' || param.InputType === 'Integer') && (
                        <p className="mt-1 text-xs text-muted">
                          {param.NumberMin !== undefined && param.NumberMax !== undefined
                            ? `Range: ${param.NumberMin} to ${param.NumberMax}`
                            : param.NumberMin !== undefined
                            ? `Minimum: ${param.NumberMin}`
                            : param.NumberMax !== undefined
                            ? `Maximum: ${param.NumberMax}`
                            : ''}
                        </p>
                      )}
                      {param.InputType === 'Text' && (
                        <p className="mt-1 text-xs text-muted">
                          {param.TextMinLen !== undefined && param.TextMaxLen !== undefined
                            ? `Length: ${param.TextMinLen} - ${param.TextMaxLen} characters`
                            : param.TextMinLen !== undefined
                            ? `Minimum: ${param.TextMinLen} characters`
                            : param.TextMaxLen !== undefined
                            ? `Maximum: ${param.TextMaxLen} characters`
                            : ''}
                        </p>
                      )}
                      </FieldMeasurementGuide>
                    </div>
                    );
                    };
                    return <>
                      {ungrouped.map(renderParameter)}
                      {Array.from(groups, ([title, fields]) => (
                        <details key={`${selectedDesign.id}:${title}`}
                          open={fields.some(param => !!validation.errors[param.InputName] ||
                            (allGuidesOpen && isActive(param) && resolveMeasurementGuide(
                              measurementGuides?.[param.InputName], parameterValues,
                            ))) || undefined}
                          className="border-t border-[var(--border)] pt-3">
                          <summary className="cursor-pointer text-sm font-medium text-secondary">{title}</summary>
                          <div className="mt-3 grid grid-cols-1 gap-4">{fields.map(renderParameter)}</div>
                        </details>
                      ))}
                    </>;
                  })()}
                </div>
              </div>
            )}
            </>}
            </MeasurementGuideProvider>
            {isBatch && batchNavigation()}

            <ValidationSummary
              errors={validation.errors}
              message="Please fix the highlighted fields above."
              testId="new-design-job-validation-error-bottom"
            />
            <div className="flex justify-end gap-4 pt-4 border-t border-[var(--border)]">
              <Link
                href={refitId ? `/design-jobs/${refitId}` : '/design-menu'}
                className="btn-neutral px-4 py-2 text-sm"
                data-testid="cancel-btn"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting || !selectedDesign || (!!CustomFormComp && !customFormValid)}
                className="btn-primary px-4 py-2 text-sm"
                data-testid="submit-btn"
              >
                {submitting
                  ? refitId ? 'Refitting...' : 'Creating Job...'
                  : refitId ? 'Refit and Reprocess' : 'Create Job'}
              </button>
            </div>
          </form>
        </div>
      </div>

    </div>
  );
}

// Wrap the page component in Suspense to handle useSearchParams
export default function CreateGeometryJobPageWrapper() {
  return (
    <Suspense fallback={
      <div className="page-shell flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--accent-blue)] mx-auto"></div>
          <p className="mt-2 text-sm text-secondary">Loading...</p>
        </div>
      </div>
    }>
      <CreateGeometryJobPage />
    </Suspense>
  );
}