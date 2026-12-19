import React, { useMemo, useRef, useState } from 'react';
import { Code2, Plus, Search, X } from 'lucide-react';
import {
  buildSamplePlaceholderData,
  formatFriendlyFieldToken,
  interpolateTemplateText,
  PLACEHOLDER_CATALOG,
  serializeInlineTokens,
  tokenizeTextForInlineEditor,
} from '@/utils/certificateDesignerEngine';

interface InlineDynamicFieldEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
}

export const InlineDynamicFieldEditor: React.FC<InlineDynamicFieldEditorProps> = ({
  value,
  onChange,
}) => {
  const [advancedMode, setAdvancedMode] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const segments = useMemo(() => tokenizeTextForInlineEditor(value || ''), [value]);
  const sampleMap = useMemo(() => buildSamplePlaceholderData('short'), []);
  const previewText = useMemo(() => interpolateTemplateText(value || '', sampleMap), [value, sampleMap]);

  const filteredFields = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return PLACEHOLDER_CATALOG;
    return PLACEHOLDER_CATALOG.filter(
      (f) => f.label.toLowerCase().includes(q) || f.group.toLowerCase().includes(q) || f.key.toLowerCase().includes(q),
    );
  }, [search]);

  const insertToken = (key: string) => {
    const token = `{{${key}}}`;
    const el = textareaRef.current;
    if (advancedMode && el) {
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? value.length;
      onChange(`${value.slice(0, start)}${token}${value.slice(end)}`);
    } else {
      const sep = value && !/\s$/.test(value) ? ' ' : '';
      onChange(`${value}${sep}${token}`);
    }
    setPickerOpen(false);
    setSearch('');
  };

  const removeSegment = (idx: number) => {
    const next = segments.filter((_, i) => i !== idx);
    onChange(serializeInlineTokens(next));
  };

  const updateTextSegment = (idx: number, nextText: string) => {
    const next = segments.map((seg, i) => (i === idx && seg.kind === 'text' ? { ...seg, value: nextText } : seg));
    onChange(serializeInlineTokens(next));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-slate-600">Content & Dynamic Fields</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="inline-flex items-center gap-0.5 rounded bg-navy-900 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-2.5 w-2.5" /> Insert Field
          </button>
          <button
            type="button"
            onClick={() => setAdvancedMode((v) => !v)}
            className={`rounded border p-0.5 ${advancedMode ? 'border-navy-600 bg-navy-50 text-navy-900' : 'border-slate-300 text-slate-500'}`}
            title={advancedMode ? 'Switch to friendly visual tokens' : 'Switch to advanced raw syntax'}
          >
            <Code2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {pickerOpen && (
        <div className="rounded-lg border border-navy-200 bg-white p-1.5 shadow-md">
          <div className="relative mb-1">
            <Search className="pointer-events-none absolute left-1.5 top-1.5 h-3 w-3 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search fields…"
              className="w-full rounded border border-slate-300 py-0.5 pl-6 pr-2 text-[10px]"
            />
          </div>
          <div className="max-h-36 space-y-0.5 overflow-auto">
            {filteredFields.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => insertToken(f.key)}
                className="flex w-full items-center justify-between rounded px-1.5 py-1 text-left text-[10px] hover:bg-beige-50"
              >
                <span className="font-semibold text-navy-900">{formatFriendlyFieldToken(f.key)}</span>
                <span className="text-[9px] text-slate-400">{f.group}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {advancedMode ? (
        <textarea
          ref={textareaRef}
          rows={3}
          aria-label="Raw template content"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border border-slate-300 px-1.5 py-1 font-mono text-[11px]"
        />
      ) : (
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-300 bg-white p-1.5">
          {segments.length === 0 && (
            <input
              type="text"
              value=""
              placeholder="Type text or click Insert Field…"
              onChange={(e) => onChange(e.target.value)}
              className="w-full border-0 p-0 text-[11px] focus:outline-none"
            />
          )}
          {segments.map((seg, idx) =>
            seg.kind === 'field' ? (
              <span
                key={`tok_${idx}_${seg.key}`}
                className="inline-flex items-center gap-1 rounded-full bg-navy-100 px-2 py-0.5 text-[10px] font-bold text-navy-900"
              >
                {formatFriendlyFieldToken(seg.key)}
                <button
                  type="button"
                  onClick={() => removeSegment(idx)}
                  className="text-navy-600 hover:text-rose-700"
                  aria-label={`Remove ${seg.key} token`}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ) : (
              <input
                key={`txt_${idx}`}
                type="text"
                value={seg.value}
                onChange={(e) => updateTextSegment(idx, e.target.value)}
                aria-label="Static text segment"
                className="min-w-[40px] flex-1 rounded px-0.5 text-[11px] text-slate-800 focus:bg-slate-50 focus:outline-none"
              />
            ),
          )}
        </div>
      )}

      <p className="rounded bg-beige-50 px-1.5 py-1 text-[10px] text-slate-600">
        <span className="font-semibold text-navy-800">Sample:</span> {previewText || '— (empty)'}
      </p>
    </div>
  );
};
