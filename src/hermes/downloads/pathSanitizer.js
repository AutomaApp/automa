const MAX_PATH_LENGTH = 240;

export function sanitizeSegment(value, fallback = 'sem-nome') {
  let result = String(value ?? '')
    .normalize('NFC')
    .replace(/\.\./g, '')
    // Control characters are forbidden in Windows filenames.
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  if (!result || result === '.') result = fallback;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(result)) {
    result = `_${result}`;
  }
  return result;
}

export function buildDownloadPath(system, group, filename) {
  const base = ['HERMES', sanitizeSegment(system), sanitizeSegment(group)];
  const name = sanitizeSegment(filename, 'download');
  const budget = MAX_PATH_LENGTH - base.join('/').length - 1;
  if (budget < 16) throw new Error('Download folder path is too long');
  const extension = /\.[^.]{1,16}$/.exec(name)?.[0] || '';
  const shortened =
    name.length <= budget
      ? name
      : `${name.slice(0, budget - extension.length)}${extension}`;
  return `${base.join('/')}/${shortened}`;
}
