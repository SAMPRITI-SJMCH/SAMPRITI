export type FormValue = string | number | boolean | null;
export type FormValues = Readonly<Record<string, FormValue>>;

export interface FieldRule {
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  oneOf?: readonly FormValue[];
  minimum?: number;
  maximum?: number;
}

export type FormRules = Readonly<Record<string, FieldRule>>;
export type FormErrors = Readonly<Record<string, readonly string[]>>;

export interface FormValidationResult {
  valid: boolean;
  errors: FormErrors;
}

export function validateForm(values: FormValues, rules: FormRules): FormValidationResult {
  const errors: Record<string, string[]> = {};
  for (const [field, rule] of Object.entries(rules)) {
    const value = values[field];
    const messages: string[] = [];
    const empty = value === undefined || value === null || value === '';
    if (rule.required && empty) {
      messages.push('This field is required.');
    } else if (!empty) {
      if (typeof value === 'string') {
        if (rule.minLength !== undefined && value.length < rule.minLength) messages.push(`Must contain at least ${rule.minLength} characters.`);
        if (rule.maxLength !== undefined && value.length > rule.maxLength) messages.push(`Must contain no more than ${rule.maxLength} characters.`);
        if (rule.pattern !== undefined) {
          let matches = false;
          try { matches = new RegExp(rule.pattern).test(value); } catch { messages.push('The field has an invalid validation pattern.'); }
          if (!matches && !messages.includes('The field has an invalid validation pattern.')) messages.push('The field format is invalid.');
        }
      }
      if (typeof value === 'number') {
        if (rule.minimum !== undefined && value < rule.minimum) messages.push(`Must be at least ${rule.minimum}.`);
        if (rule.maximum !== undefined && value > rule.maximum) messages.push(`Must be no more than ${rule.maximum}.`);
      }
      if (rule.oneOf && !rule.oneOf.includes(value)) messages.push('The selected value is not permitted.');
    }
    if (messages.length) errors[field] = messages;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
