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

function validateRuleConfiguration(rule: FieldRule, field: string, errors: string[]): void {
  for (const [name, value] of [['minLength', rule.minLength], ['maxLength', rule.maxLength], ['minimum', rule.minimum], ['maximum', rule.maximum]] as const) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      errors.push(`The ${name} validation rule is invalid.`);
    }
  }
  if (rule.minLength !== undefined && rule.maxLength !== undefined && rule.minLength > rule.maxLength) {
    errors.push('The minimum length exceeds the maximum length.');
  }
  if (rule.minimum !== undefined && rule.maximum !== undefined && rule.minimum > rule.maximum) {
    errors.push('The minimum value exceeds the maximum value.');
  }
  if (rule.oneOf !== undefined && rule.oneOf.length === 0) errors.push('The allowed-value list must not be empty.');
  void field;
}

export function validateForm(values: FormValues, rules: FormRules): FormValidationResult {
  // A null-prototype map keeps special field names such as `__proto__` safe.
  const errors = Object.create(null) as Record<string, string[]>;
  for (const [field, rule] of Object.entries(rules)) {
    const messages: string[] = [];
    validateRuleConfiguration(rule, field, messages);
    // Only explicitly supplied own properties count as form input.
    const value = Object.hasOwn(values, field) ? values[field] : undefined;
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
        if (!Number.isFinite(value)) messages.push('The value must be a finite number.');
        else {
          if (rule.minimum !== undefined && value < rule.minimum) messages.push(`Must be at least ${rule.minimum}.`);
          if (rule.maximum !== undefined && value > rule.maximum) messages.push(`Must be no more than ${rule.maximum}.`);
        }
      }
      if (rule.oneOf && !rule.oneOf.includes(value)) messages.push('The selected value is not permitted.');
    }
    if (messages.length) errors[field] = messages;
  }
  return { valid: Object.keys(errors).length === 0, errors };
}
