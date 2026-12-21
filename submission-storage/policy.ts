import { StorageError } from './provider';

const MiB = 1024 * 1024;
const MAX_BYTES = 20 * MiB;
const MAX_FILES = 5;

export const FORMATS = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  png: 'image/png',
} as const;

type Format = keyof typeof FORMATS;

export const ROLLOUT_PATH = 'config_published/sampriti/submission_rollout';
export const PILOT_UID = /^[A-Za-z0-9_-]{1,128}$/;
const REVISION = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface SubmissionStoragePolicy {
  mode: 'disabled' | 'pilot' | 'all';
  maxFileBytes: number;
  maxFiles: number;
  formats: Format[];
}

export function readStoragePolicy(value: unknown): SubmissionStoragePolicy & { revision: string } {
  const defaults = {
    mode: 'disabled' as const,
    revision: '',
    maxFileBytes: MAX_BYTES,
    maxFiles: MAX_FILES,
    formats: Object.keys(FORMATS) as Format[],
  };
  if (!value || typeof value !== 'object') return defaults;
  const config = value as Partial<SubmissionStoragePolicy> & { revision?: string };
  if (Array.isArray(value) || !Number.isSafeInteger(config.maxFileBytes) || Number(config.maxFileBytes) <= 0 ||
      Number(config.maxFileBytes) > MAX_BYTES ||
      !Number.isSafeInteger(config.maxFiles) || Number(config.maxFiles) <= 0 ||
      Number(config.maxFiles) > MAX_FILES ||
      !Array.isArray(config.formats) || !config.formats.length ||
      !config.formats.every((format) => typeof format === 'string' && Object.hasOwn(FORMATS, format))) {
    return defaults;
  }
  const revision = typeof config.revision === 'string' && REVISION.test(config.revision) ? config.revision : '';
  return {
    mode: revision && (config.mode === 'pilot' || config.mode === 'all') ? config.mode : 'disabled',
    revision,
    maxFileBytes: config.maxFileBytes as number,
    maxFiles: config.maxFiles as number,
    formats: [...new Set(config.formats)],
  };
}

export function validateFileDeclaration(policy: SubmissionStoragePolicy, name: string, sizeBytes: number) {
  if (name.trim() !== name || !name || new TextEncoder().encode(name).length > 180 ||
      /[/\\\p{Cc}\p{Cf}]/u.test(name)) {
    throw new StorageError('invalid', 'Choose a file with a valid name.');
  }
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > policy.maxFileBytes) {
    throw new StorageError('invalid', 'File is empty or exceeds the upload size limit.');
  }
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const format = (extension === 'jpeg' ? 'jpg' : extension) as Format;
  if (!name.includes('.') || !policy.formats.includes(format)) {
    throw new StorageError('invalid', 'This file format is disabled or unsupported.');
  }
  return { name, sizeBytes, format, contentType: FORMATS[format] };
}

export function validateFilePrefix(format: Format, bytes: Uint8Array) {
  const matches = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[index + offset] === byte);
  const ascii = (signature: string, offset = 0) =>
    matches(Array.from(signature, (character) => character.charCodeAt(0)), offset);

  let valid: boolean;
  switch (format) {
    case 'pdf': valid = ascii('%PDF-'); break;
    case 'jpg': valid = matches([0xff, 0xd8, 0xff]); break;
    case 'png': valid = matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
    case 'docx':
    case 'pptx':
    case 'xlsx': valid = matches([0x50, 0x4b, 0x03, 0x04]); break;
  }
  if (!valid) throw new StorageError('invalid', 'File content does not match the selected format.');
}

const officeMainPart = {
  docx: 'word/document.xml',
  pptx: 'ppt/presentation.xml',
  xlsx: 'xl/workbook.xml',
} as const;

// Read the ZIP directory without decompressing any member.
export function validateOfficePackage(format: Format, bytes: Uint8Array) {
  if (format !== 'docx' && format !== 'pptx' && format !== 'xlsx') return;
  const invalid = () => new StorageError('invalid', 'File is not a supported Office document.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const endMin = Math.max(0, bytes.length - 65_557);
  let end = bytes.length - 22;
  for (; end >= endMin; end--) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === bytes.length) break;
  }
  if (end < endMin || view.getUint32(end + 4, true) !== 0) throw invalid();
  const entries = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (!entries || entries > 4096 || entries !== view.getUint16(end + 8, true) ||
      offset + view.getUint32(end + 12, true) !== end) throw invalid();
  let expanded = 0;
  let hasContentTypes = false;
  let hasMain = false;
  const decoder = new TextDecoder();
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || view.getUint32(offset, true) !== 0x02014b50 ||
        (view.getUint16(offset + 8, true) & 1)) throw invalid();
    const nameLength = view.getUint16(offset + 28, true);
    const next = offset + 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    expanded += view.getUint32(offset + 24, true);
    if (next > end || expanded > 200 * MiB) throw invalid();
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (/vbaProject\.bin$/i.test(name)) throw invalid();
    if (name === '[Content_Types].xml') hasContentTypes = true;
    if (name === officeMainPart[format]) hasMain = true;
    offset = next;
  }
  if (offset !== end || !hasContentTypes || !hasMain) throw invalid();
}
