export const MAX_PATH_LENGTH = 160;
const MIN_FILENAME_BUDGET = 16;

// Windows forbids ASCII control chars, reserved chars, and bidi/zero-width spoofing chars.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS_RE = /[\\/:*?"<>|\x00-\x1f\x7f]/g;
const INVISIBLE_CHARS_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const WINDOWS_RESERVED_RE =
  /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(\s*\..*)?$/i;

function stripTraversal(text) {
  let current = text;
  while (current.includes('..')) {
    current = current.replace(/\.\./g, ' ');
  }
  return current;
}

function sliceByCodeUnitsSafe(text, maxLength) {
  if (text.length <= maxLength) return text;
  const chars = Array.from(text);
  let output = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (output.length + ch.length > maxLength) break;
    output += ch;
  }
  return output;
}

export function sanitizeSegment(value, fallback = 'sem-nome', maxLength = 0) {
  let result = stripTraversal(
    String(value ?? '')
      .normalize('NFC')
      .replace(INVISIBLE_CHARS_RE, '')
      .replace(FORBIDDEN_CHARS_RE, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/g, '');

  if (maxLength > 0 && result.length > maxLength) {
    result = sliceByCodeUnitsSafe(result, maxLength)
      .trim()
      .replace(/^\.+/, '')
      .replace(/[. ]+$/g, '');
  }

  if (!result || result === '.') {
    result =
      maxLength > 0
        ? sliceByCodeUnitsSafe(fallback, maxLength) || 'f'
        : fallback;
  }

  if (WINDOWS_RESERVED_RE.test(result)) {
    result = `_${result}`;
    if (maxLength > 0 && result.length > maxLength) {
      result =
        sliceByCodeUnitsSafe(result, maxLength).replace(/[. ]+$/g, '') || 'f';
    }
  }

  return result;
}

export function composeFilename(prefix, filename, fallback = 'download') {
  const rawPrefix = String(prefix ?? '');
  const cleanName = sanitizeSegment(filename, fallback);
  if (!rawPrefix.trim()) return cleanName;

  const trailingSepMatch = /([-_\s]+)$/.exec(rawPrefix);
  const basePrefix = sanitizeSegment(rawPrefix.replace(/[-_\s]+$/, ''), '');
  if (!basePrefix) return cleanName;

  let separator = '_';
  if (trailingSepMatch) {
    const lastChar = trailingSepMatch[1].slice(-1);
    separator = lastChar === '-' || lastChar === '_' ? lastChar : ' ';
  }

  return sanitizeSegment(`${basePrefix}${separator}${cleanName}`, fallback);
}

export function buildDownloadPath(system, group, filename) {
  const base = ['HERMES', sanitizeSegment(system), sanitizeSegment(group)];
  const basePath = base.join('/');
  const budget = MAX_PATH_LENGTH - basePath.length - 1;
  if (budget < MIN_FILENAME_BUDGET) {
    throw new Error('Download folder path is too long');
  }

  const name = sanitizeSegment(filename, 'download');
  const rawExtension = /\.[^.]{1,16}$/.exec(name)?.[0] || '';
  const safeExtension =
    rawExtension && rawExtension.length < budget ? rawExtension : '';

  let finalName = name;
  if (name.length > budget) {
    const stemBudget = Math.max(1, budget - safeExtension.length);
    const rawStem = safeExtension
      ? name.slice(0, name.length - safeExtension.length)
      : name;
    const truncatedStem = sanitizeSegment(rawStem, 'download', stemBudget);
    finalName = `${truncatedStem}${safeExtension}`;
    if (finalName.length > budget) {
      const reducedStem = sanitizeSegment(
        truncatedStem,
        'download',
        Math.max(1, budget - safeExtension.length - 1)
      );
      finalName = `${reducedStem}${safeExtension}`;
    }
  }

  return `${basePath}/${finalName}`;
}
