import type {
  AttachmentRef,
  FormFieldConfig,
  FormFieldType,
  FormPurpose,
  FormResponse,
  FormSchemaDefinition,
} from '@/types/domain';

export const FORM_FIELD_TYPE_CATALOG: Array<{
  type: FormFieldType;
  label: string;
  supportsOptions: boolean;
  description: string;
}> = [
  { type: 'short_text', label: 'Short Text', supportsOptions: false, description: 'Single-line title, topic, or short answer' },
  { type: 'long_text', label: 'Long Text', supportsOptions: false, description: 'Multi-line abstract, statement, or reflection' },
  { type: 'email', label: 'Email Address', supportsOptions: false, description: 'Validated institutional/personal email' },
  { type: 'phone', label: 'Phone Number', supportsOptions: false, description: 'Contact phone number (collected only when needed)' },
  { type: 'number', label: 'Numeric Field', supportsOptions: false, description: 'Bounded integer or decimal number' },
  { type: 'date', label: 'Date Picker', supportsOptions: false, description: 'Calendar date selection' },
  { type: 'dropdown', label: 'Dropdown Select', supportsOptions: true, description: 'Single choice from a dropdown list' },
  { type: 'multiple_choice', label: 'Multiple Choice', supportsOptions: true, description: 'Radio buttons for mutually exclusive selection' },
  { type: 'checkboxes', label: 'Checkboxes', supportsOptions: true, description: 'Multi-select checkboxes' },
  { type: 'file_upload', label: 'File Upload', supportsOptions: false, description: 'PDF, manuscript, or image attachment' },
  { type: 'consent', label: 'Consent & Acknowledgement', supportsOptions: false, description: 'Explicit checkbox confirmation of rules/privacy' },
  { type: 'section_heading', label: 'Section Heading', supportsOptions: false, description: 'Visual divider and instructions block (non-input)' },
];

export function validateFormSchema(schema: FormSchemaDefinition): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!schema.title || schema.title.trim().length < 2) {
    errors.push('Form title must contain at least 2 characters.');
  }
  if (!Number.isFinite(schema.retentionDays) || schema.retentionDays < 7 || schema.retentionDays > 3650) {
    errors.push('Data retention period must be between 7 and 3650 days.');
  }
  if (!Array.isArray(schema.fields) || schema.fields.length === 0) {
    errors.push('Add at least one form field or heading before saving.');
    return { valid: false, errors };
  }

  const seen = new Set<string>();
  for (const field of schema.fields) {
    if (!field.id || seen.has(field.id)) {
      errors.push(`Duplicate or empty field ID "${field.id}".`);
    }
    seen.add(field.id);
    if (!field.label || !field.label.trim()) {
      errors.push('Every form field requires a non-empty label.');
    }
    if (/<script/i.test(field.label) || /<script/i.test(field.helpText || '')) {
      errors.push('Executable script tags are strictly forbidden in form configuration.');
    }
    if (
      (field.type === 'dropdown' || field.type === 'multiple_choice' || field.type === 'checkboxes') &&
      (!Array.isArray(field.options) || field.options.filter((o) => o.trim()).length < 2)
    ) {
      errors.push(`Choice field "${field.label}" must define at least 2 options.`);
    }
    if (
      field.validation?.minValue !== undefined &&
      field.validation?.maxValue !== undefined &&
      field.validation.minValue > field.validation.maxValue
    ) {
      errors.push(`Numeric field "${field.label}" minimum value exceeds maximum value.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateFormSubmission(
  schema: FormSchemaDefinition,
  answers: Record<string, unknown>,
  attachments: AttachmentRef[] = [],
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  for (const field of schema.fields) {
    if (field.type === 'section_heading') continue;
    const raw = answers[field.id];

    if (field.type === 'file_upload') {
      const hasFiles = attachments.length > 0 || (Array.isArray(raw) && raw.length > 0);
      if (field.required && !hasFiles) {
        errors[field.id] = `${field.label} requires a file upload.`;
      }
      continue;
    }

    if (field.type === 'consent') {
      if (field.required && raw !== true) {
        errors[field.id] = `You must confirm "${field.label}" to continue.`;
      }
      continue;
    }

    if (field.type === 'checkboxes') {
      const selected = Array.isArray(raw) ? raw.filter(Boolean) : [];
      if (field.required && selected.length === 0) {
        errors[field.id] = `Select at least one option for "${field.label}".`;
      }
      continue;
    }

    const str = raw === undefined || raw === null ? '' : String(raw).trim();
    if (field.required && !str) {
      errors[field.id] = `${field.label} is required.`;
      continue;
    }
    if (!str) continue;

    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
      errors[field.id] = 'Enter a valid email address.';
    }
    if (field.type === 'phone' && str.replace(/[^0-9+]/g, '').length < 7) {
      errors[field.id] = 'Enter a valid phone number.';
    }
    if (field.type === 'number') {
      const num = Number(str);
      if (!Number.isFinite(num)) {
        errors[field.id] = 'Enter a valid number.';
      } else {
        if (field.validation?.minValue !== undefined && num < field.validation.minValue) {
          errors[field.id] = `Minimum value is ${field.validation.minValue}.`;
        }
        if (field.validation?.maxValue !== undefined && num > field.validation.maxValue) {
          errors[field.id] = `Maximum value is ${field.validation.maxValue}.`;
        }
      }
    }
    if ((field.type === 'short_text' || field.type === 'long_text') && field.validation) {
      if (field.validation.minLength !== undefined && str.length < field.validation.minLength) {
        errors[field.id] = `Minimum ${field.validation.minLength} characters required.`;
      }
      if (field.validation.maxLength !== undefined && str.length > field.validation.maxLength) {
        errors[field.id] = `Maximum ${field.validation.maxLength} characters allowed.`;
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

function escapeCsvCell(value: unknown): string {
  const raw = Array.isArray(value)
    ? value.join('; ')
    : value === null || value === undefined
      ? ''
      : String(value);
  // Neutralize CSV formula injection in spreadsheet tools (=, +, -, @, tab, cr)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportResponsesToCsv(
  fields: FormFieldConfig[],
  responses: FormResponse[],
): string {
  const activeFields = fields.filter((f) => f.type !== 'section_heading');
  const headers = [
    'Response ID',
    'Respondent',
    'Participant Code',
    'Form Version',
    'Submitted At',
    ...activeFields.map((f) => f.label),
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const r of responses) {
    const row = [
      r.id,
      r.respondentName,
      r.participantCode || '',
      `v${r.formVersionNumber}`,
      r.createdAt,
      ...activeFields.map((f) => {
        if (f.type === 'file_upload') {
          return (r.attachments || []).map((a) => `${a.name} (${a.url})`).join('; ');
        }
        return r.answers?.[f.id];
      }),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

export const STARTER_FORM_TEMPLATES: Array<{
  id: string;
  purpose: FormPurpose;
  schema: FormSchemaDefinition;
}> = [
  {
    id: 'starter_registration_form',
    purpose: 'registration',
    schema: {
      title: 'Standard Event & Competition Registration Form',
      description: 'Collects minimal required participant details and competition acknowledgement.',
      purpose: 'registration',
      collectMinimalPiiOnly: true,
      retentionDays: 365,
      fields: [
        { id: 'intro', type: 'section_heading', label: 'Participant Details', helpText: 'Only essential society & academic identifiers are collected.', required: false, sortOrder: 1 },
        { id: 'batch_dept', type: 'short_text', label: 'Batch / Department', placeholder: 'e.g., MBBS 2023 / Pathology', required: true, containsPersonalData: false, sortOrder: 2 },
        { id: 'track', type: 'dropdown', label: 'Participation Category', options: ['General Participant', 'Presenting Author', 'Team Representative'], required: true, sortOrder: 3 },
        { id: 'rules_ack', type: 'consent', label: 'I agree to abide by SAMPRITI competition guidelines and originality rules.', required: true, sortOrder: 4 },
      ],
    },
  },
  {
    id: 'starter_submission_form',
    purpose: 'submission',
    schema: {
      title: 'Competition Round Submission Form',
      description: 'Structured abstract/entry upload bound to competition round.',
      purpose: 'submission',
      collectMinimalPiiOnly: true,
      retentionDays: 730,
      fields: [
        { id: 'entry_title', type: 'short_text', label: 'Entry Title', required: true, validation: { minLength: 5, maxLength: 140 }, sortOrder: 1 },
        { id: 'abstract_summary', type: 'long_text', label: 'Abstract / Artist Statement', required: true, validation: { minLength: 20, maxLength: 2500 }, sortOrder: 2 },
        { id: 'entry_file', type: 'file_upload', label: 'Upload Manuscript / Media File', required: true, validation: { allowedFileTypes: ['pdf', 'doc', 'image'], maxFileSizeMb: 15 }, sortOrder: 3 },
        { id: 'originality', type: 'consent', label: 'I confirm this submission is original work with no identifying watermark if anonymous judging applies.', required: true, sortOrder: 4 },
      ],
    },
  },
  {
    id: 'starter_feedback_form',
    purpose: 'feedback',
    schema: {
      title: 'Post-Event Session Feedback Form',
      description: 'Captures structured ratings and takeaways after workshops or symposia.',
      purpose: 'feedback',
      collectMinimalPiiOnly: true,
      retentionDays: 180,
      fields: [
        { id: 'rating', type: 'number', label: 'Overall Session Rating (1–10)', required: true, validation: { minValue: 1, maxValue: 10 }, sortOrder: 1 },
        { id: 'quality', type: 'multiple_choice', label: 'How relevant was the content?', options: ['Highly Relevant', 'Moderately Relevant', 'Needs Improvement'], required: true, sortOrder: 2 },
        { id: 'comments', type: 'long_text', label: 'Suggestions for Future Sessions', required: false, sortOrder: 3 },
      ],
    },
  },
  {
    id: 'starter_attendance_form',
    purpose: 'attendance',
    schema: {
      title: 'Event Attendance Check-In Record',
      description: 'Digital attendance verification log with session feedback acknowledgement.',
      purpose: 'attendance',
      collectMinimalPiiOnly: true,
      retentionDays: 365,
      fields: [
        { id: 'checkin_mode', type: 'multiple_choice', label: 'Attendance Mode', options: ['In-Person Venue', 'Verified Online Stream'], required: true, sortOrder: 1 },
        { id: 'checkin_date', type: 'date', label: 'Session Date', required: true, sortOrder: 2 },
        { id: 'confirm_presence', type: 'consent', label: 'I confirm my live participation in this SAMPRITI session.', required: true, sortOrder: 3 },
      ],
    },
  },
  {
    id: 'starter_judging_notes_form',
    purpose: 'judging',
    schema: {
      title: 'Judge Qualitative Evaluation Notes Form',
      description: 'Captures judge conflict-of-interest attestation and structured feedback notes.',
      purpose: 'judging',
      collectMinimalPiiOnly: true,
      retentionDays: 730,
      fields: [
        { id: 'strengths', type: 'long_text', label: 'Key Strengths Observed', required: true, sortOrder: 1 },
        { id: 'improvements', type: 'long_text', label: 'Constructive Critique', required: false, sortOrder: 2 },
        { id: 'coi', type: 'consent', label: 'I declare no conflict of interest with this entry.', required: true, sortOrder: 3 },
      ],
    },
  },
];
