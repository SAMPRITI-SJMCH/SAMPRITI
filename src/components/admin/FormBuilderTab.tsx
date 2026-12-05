import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  Rocket,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import {
  FORM_FIELD_TYPE_CATALOG,
  STARTER_FORM_TEMPLATES,
  exportResponsesToCsv,
  validateFormSubmission,
} from '@/config/formEngine';
import type {
  FormDefinition,
  FormFieldConfig,
  FormFieldType,
  FormPurpose,
  FormResponse,
  FormSchemaDefinition,
  FormVersion,
} from '@/types/domain';

interface FormBuilderTabProps {
  formDefinitions: FormDefinition[];
  formVersions: FormVersion[];
  formResponses: FormResponse[];
  canManage: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

export const FormBuilderTab: React.FC<FormBuilderTabProps> = ({
  formDefinitions,
  formVersions,
  formResponses,
  canManage,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const [selectedFormId, setSelectedFormId] = useState<string>(
    () => formDefinitions[0]?.id || 'custom_event_form',
  );
  const [schema, setSchema] = useState<FormSchemaDefinition>(() =>
    structuredClone(formDefinitions[0]?.draft || STARTER_FORM_TEMPLATES[0].schema),
  );
  const [changeSummary, setChangeSummary] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, unknown>>({});
  const [previewResult, setPreviewResult] = useState<string | null>(null);
  const [responseSearch, setResponseSearch] = useState('');
  const [responseFilterFormId, setResponseFilterFormId] = useState<string>('all');

  const selectedForm = formDefinitions.find((f) => f.id === selectedFormId) || null;
  const versionsForSelected = useMemo(
    () => formVersions.filter((v) => v.formId === selectedFormId),
    [formVersions, selectedFormId],
  );

  const filteredResponses = useMemo(() => {
    const q = responseSearch.trim().toLowerCase();
    return formResponses.filter((r) => {
      if (responseFilterFormId !== 'all' && r.formId !== responseFilterFormId) return false;
      if (!q) return true;
      return (
        r.respondentName.toLowerCase().includes(q) ||
        (r.participantCode || '').toLowerCase().includes(q) ||
        r.formTitle.toLowerCase().includes(q) ||
        JSON.stringify(r.answers).toLowerCase().includes(q)
      );
    });
  }, [formResponses, responseFilterFormId, responseSearch]);

  const runAction = async (fn: () => Promise<string>) => {
    onActionStart();
    try {
      const msg = await fn();
      onSuccess(msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Form operation failed.');
    } finally {
      onActionEnd();
    }
  };

  const addField = (type: FormFieldType) => {
    const cat = FORM_FIELD_TYPE_CATALOG.find((c) => c.type === type)!;
    const id = `field_${schema.fields.length + 1}_${Date.now().toString(36).slice(-3)}`;
    const nextField: FormFieldConfig = {
      id,
      type,
      label: cat.label,
      required: type !== 'section_heading',
      options: cat.supportsOptions ? ['Option A', 'Option B'] : undefined,
      sortOrder: schema.fields.length + 1,
      containsPersonalData: type === 'email' || type === 'phone',
    };
    setSchema({ ...schema, fields: [...schema.fields, nextField] });
  };

  const moveField = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= schema.fields.length) return;
    const next = [...schema.fields];
    [next[idx], next[target]] = [next[target], next[idx]];
    setSchema({ ...schema, fields: next.map((f, i) => ({ ...f, sortOrder: i + 1 })) });
  };

  const handleDownloadCsv = () => {
    const targetForm =
      responseFilterFormId !== 'all'
        ? formDefinitions.find((f) => f.id === responseFilterFormId)
        : selectedForm;
    const fields = targetForm?.latestPublishedSchema?.fields || targetForm?.draft.fields || schema.fields;
    const csv = exportResponsesToCsv(fields, filteredResponses);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${responseFilterFormId === 'all' ? 'sampriti_form_responses' : responseFilterFormId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-bold text-navy-900">
              No-Code Dynamic Form Builder &amp; Version History
            </h3>
            <p className="text-xs text-slate-600">
              Design registration, submission, feedback, attendance &amp; judging forms. Each submission permanently records the published form version used.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await backendApi.initializeStarterForms();
                  return `Loaded ${res.seededCount} starter purpose forms cleanly.`;
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-100"
            >
              <Sparkles className="h-3.5 w-3.5" /> Initialize Starter Forms
            </button>
          )}
        </div>

        {/* Form Selector Pills */}
        <div className="flex flex-wrap gap-2">
          {formDefinitions.map((fd) => (
            <button
              key={fd.id}
              type="button"
              onClick={() => {
                setSelectedFormId(fd.id);
                setSchema(structuredClone(fd.draft));
                setResponseFilterFormId(fd.id);
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                selectedFormId === fd.id
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : 'border-beige-300 bg-beige-50 text-navy-900 hover:bg-white'
              }`}
            >
              {fd.title} <span className="opacity-75">({fd.purpose} • v{fd.latestVersionNumber})</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const newId = `form_${Date.now().toString(36)}`;
              setSelectedFormId(newId);
              setSchema({
                title: 'New Custom Society Form',
                description: 'Custom dynamic form',
                purpose: 'registration',
                collectMinimalPiiOnly: true,
                retentionDays: 365,
                fields: structuredClone(STARTER_FORM_TEMPLATES[0].schema.fields),
              });
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-dashed border-navy-400 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-beige-50"
          >
            <Plus className="h-3.5 w-3.5" /> New Form
          </button>
        </div>

        {/* Form Settings */}
        <div className="grid gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Form Title</label>
            <input value={schema.title} onChange={(e) => setSchema({ ...schema, title: e.target.value })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Purpose</label>
            <select value={schema.purpose} onChange={(e) => setSchema({ ...schema, purpose: e.target.value as FormPurpose })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs">
              <option value="registration">Registration Form</option>
              <option value="submission">Submission Form</option>
              <option value="feedback">Feedback Form</option>
              <option value="attendance">Attendance Form</option>
              <option value="judging">Judging Notes Form</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Retention Policy (Days)</label>
            <input type="number" min={7} max={3650} value={schema.retentionDays} onChange={(e) => setSchema({ ...schema, retentionDays: Number(e.target.value) })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Form Description</label>
            <input value={schema.description} onChange={(e) => setSchema({ ...schema, description: e.target.value })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
          </div>
          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-navy-900">
              <input type="checkbox" checked={schema.collectMinimalPiiOnly} onChange={(e) => setSchema({ ...schema, collectMinimalPiiOnly: e.target.checked })} />
              <Lock className="h-3 w-3 text-emerald-700" /> Minimal PII Safeguard
            </label>
          </div>
        </div>

        {/* Add Field Palette & Mode Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {FORM_FIELD_TYPE_CATALOG.map((ft) => (
              <button
                key={ft.type}
                type="button"
                onClick={() => addField(ft.type)}
                className="inline-flex items-center gap-1 rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-beige-100"
              >
                <Plus className="h-3 w-3" /> {ft.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => { setPreviewMode((p) => !p); setPreviewResult(null); }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
          >
            <Eye className="h-3.5 w-3.5" /> {previewMode ? 'Back to Designer' : 'Interactive Preview'}
          </button>
        </div>

        {/* Field Editor vs Interactive Preview */}
        {!previewMode ? (
          <div className="space-y-2.5">
            {schema.fields.map((field, idx) => (
              <div key={field.id} className="rounded-xl border border-beige-300 bg-beige-50/50 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-navy-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      {field.type.replace('_', ' ')}
                    </span>
                    <input
                      value={field.label}
                      onChange={(e) =>
                        setSchema({
                          ...schema,
                          fields: schema.fields.map((f, i) => i === idx ? { ...f, label: e.target.value } : f),
                        })
                      }
                      className="rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-xs font-semibold min-w-[240px]"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    {field.type !== 'section_heading' && (
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) =>
                            setSchema({
                              ...schema,
                              fields: schema.fields.map((f, i) => i === idx ? { ...f, required: e.target.checked } : f),
                            })
                          }
                        />
                        Required
                      </label>
                    )}
                    <button type="button" onClick={() => moveField(idx, -1)} className="rounded border border-beige-300 bg-white p-1"><ArrowUp className="h-3 w-3" /></button>
                    <button type="button" onClick={() => moveField(idx, 1)} className="rounded border border-beige-300 bg-white p-1"><ArrowDown className="h-3 w-3" /></button>
                    <button
                      type="button"
                      onClick={() => setSchema({ ...schema, fields: schema.fields.filter((_, i) => i !== idx) })}
                      className="rounded p-1 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {(field.type === 'dropdown' || field.type === 'multiple_choice' || field.type === 'checkboxes') && (
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Options (comma-separated)</label>
                    <input
                      value={(field.options || []).join(', ')}
                      onChange={(e) =>
                        setSchema({
                          ...schema,
                          fields: schema.fields.map((f, i) =>
                            i === idx ? { ...f, options: e.target.value.split(',').map((s) => s.trim()) } : f,
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-[11px]"
                    />
                  </div>
                )}

                {(field.type === 'short_text' || field.type === 'long_text' || field.type === 'number') && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <input
                      placeholder={field.type === 'number' ? 'Min value' : 'Min length'}
                      type="number"
                      value={field.type === 'number' ? field.validation?.minValue ?? '' : field.validation?.minLength ?? ''}
                      onChange={(e) =>
                        setSchema({
                          ...schema,
                          fields: schema.fields.map((f, i) =>
                            i === idx
                              ? {
                                ...f,
                                validation: {
                                  ...f.validation,
                                  ...(field.type === 'number'
                                    ? { minValue: e.target.value ? Number(e.target.value) : undefined }
                                    : { minLength: e.target.value ? Number(e.target.value) : undefined }),
                                },
                              }
                              : f,
                          ),
                        })
                      }
                      className="rounded-lg border border-beige-300 bg-white px-2 py-1"
                    />
                    <input
                      placeholder={field.type === 'number' ? 'Max value' : 'Max length'}
                      type="number"
                      value={field.type === 'number' ? field.validation?.maxValue ?? '' : field.validation?.maxLength ?? ''}
                      onChange={(e) =>
                        setSchema({
                          ...schema,
                          fields: schema.fields.map((f, i) =>
                            i === idx
                              ? {
                                ...f,
                                validation: {
                                  ...f.validation,
                                  ...(field.type === 'number'
                                    ? { maxValue: e.target.value ? Number(e.target.value) : undefined }
                                    : { maxLength: e.target.value ? Number(e.target.value) : undefined }),
                                },
                              }
                              : f,
                          ),
                        })
                      }
                      className="rounded-lg border border-beige-300 bg-white px-2 py-1"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-navy-200 bg-beige-50/70 p-5 space-y-4">
            <div>
              <h4 className="font-serif text-base font-bold text-navy-900">{schema.title} (Interactive Preview)</h4>
              <p className="text-xs text-slate-600">{schema.description}</p>
            </div>
            {schema.fields.map((f) => (
              <div key={f.id}>
                {f.type === 'section_heading' ? (
                  <div className="border-b border-beige-300 pt-2 pb-1">
                    <p className="font-serif text-sm font-bold text-navy-900">{f.label}</p>
                    {f.helpText && <p className="text-[11px] text-slate-600">{f.helpText}</p>}
                  </div>
                ) : f.type === 'consent' ? (
                  <label className="inline-flex items-start gap-2 text-xs font-semibold text-navy-900">
                    <input type="checkbox" checked={Boolean(previewAnswers[f.id])} onChange={(e) => setPreviewAnswers({ ...previewAnswers, [f.id]: e.target.checked })} />
                    {f.label} {f.required && '*'}
                  </label>
                ) : f.type === 'long_text' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label} {f.required && '*'}</label>
                    <textarea rows={2} value={String(previewAnswers[f.id] || '')} onChange={(e) => setPreviewAnswers({ ...previewAnswers, [f.id]: e.target.value })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
                  </div>
                ) : f.type === 'dropdown' ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label} {f.required && '*'}</label>
                    <select value={String(previewAnswers[f.id] || '')} onChange={(e) => setPreviewAnswers({ ...previewAnswers, [f.id]: e.target.value })} className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs">
                      <option value="">Select...</option>
                      {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">{f.label} {f.required && '*'}</label>
                    <input
                      type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'}
                      value={String(previewAnswers[f.id] || '')}
                      onChange={(e) => setPreviewAnswers({ ...previewAnswers, [f.id]: e.target.value })}
                      className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>
            ))}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const res = validateFormSubmission(schema, previewAnswers, []);
                  setPreviewResult(res.valid ? 'Validation passed cleanly!' : Object.values(res.errors)[0]);
                }}
                className="rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                Test Validation Rules
              </button>
              {previewResult && <span className="text-xs font-semibold text-navy-900">{previewResult}</span>}
            </div>
          </div>
        )}

        {/* Save Draft & Publish Bar */}
        {canManage && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige-200 pt-4">
            <input
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              placeholder="Publish note (e.g., Added abstract word validation)"
              className="flex-1 min-w-[220px] rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const res = await backendApi.saveFormDefinitionDraft({ formId: selectedFormId, schema });
                    setSelectedFormId(res.formId);
                    return `Saved draft form "${schema.title}".`;
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-beige-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
              >
                <Save className="h-3.5 w-3.5" /> Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(async () => {
                    const res = await backendApi.publishFormDefinition({ formId: selectedFormId, schema, changeSummary });
                    setChangeSummary('');
                    return `Published immutable form version v${res.versionNumber} (${res.versionId}).`;
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white"
              >
                <Rocket className="h-3.5 w-3.5" /> Publish Form Version
              </button>
            </div>
          </div>
        )}

        {/* Immutable Form Version History */}
        {versionsForSelected.length > 0 && (
          <div className="rounded-xl border border-beige-200 p-3 space-y-2">
            <p className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <History className="h-3.5 w-3.5" /> Published Form Version History ({versionsForSelected.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {versionsForSelected.map((v) => (
                <span key={v.id} className="inline-flex items-center gap-1 rounded-lg border border-beige-300 bg-beige-50 px-2.5 py-1 text-[11px] text-navy-900">
                  <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                  <strong>v{v.versionNumber}</strong> — {v.changeSummary} ({v.schema.fields.length} fields)
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Authorized Response Browser & CSV Export */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="flex items-center gap-1.5 font-serif text-base font-bold text-navy-900">
              <FileSpreadsheet className="h-4 w-4" /> Form Response Browser &amp; Authorized Export ({filteredResponses.length})
            </h4>
            <p className="text-[11px] text-slate-600">
              Restricted to event administrators. Every response preserves the immutable formVersionId used at submission time.
            </p>
          </div>
          <button
            type="button"
            disabled={filteredResponses.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <input
            value={responseSearch}
            onChange={(e) => setResponseSearch(e.target.value)}
            placeholder="Search by respondent, participant code, or answer..."
            className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
          />
          <select
            value={responseFilterFormId}
            onChange={(e) => setResponseFilterFormId(e.target.value)}
            className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
          >
            <option value="all">All Forms ({formResponses.length} responses)</option>
            {formDefinitions.map((f) => (
              <option key={f.id} value={f.id}>{f.title}</option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-beige-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Respondent</th>
                <th className="py-2 pr-3">Form &amp; Version</th>
                <th className="py-2 pr-3">Submitted</th>
                <th className="py-2">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {filteredResponses.slice(0, 25).map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3 font-semibold text-navy-900">
                    {r.respondentName} {r.participantCode ? `(${r.participantCode})` : ''}
                  </td>
                  <td className="py-2 pr-3">
                    {r.formTitle} <span className="rounded bg-beige-100 px-1.5 py-0.5 text-[10px]">v{r.formVersionNumber}</span>
                  </td>
                  <td className="py-2 pr-3 text-slate-500">{r.createdAt ? new Date(r.createdAt).toLocaleString('en-IN') : ''}</td>
                  <td className="py-2 max-w-xs truncate text-slate-700">{JSON.stringify(r.answers)}</td>
                </tr>
              ))}
              {filteredResponses.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">No form responses recorded for this filter yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
