import readXlsxFile, { readSheetNames } from 'read-excel-file';

const LEGACY_XLS_ERROR =
  'Legacy .xls files are not supported. Please convert the spreadsheet to .xlsx.';

function stripPathQuery(filePath) {
  return String(filePath || '')
    .trim()
    .split(/[?#]/)[0];
}

export function isLegacyXlsFilePath(filePath) {
  return /\.xls$/i.test(stripPathQuery(filePath));
}

export function isExcelFilePath(filePath) {
  return /\.xlsx?$/i.test(stripPathQuery(filePath));
}

function cellPosition(cell) {
  const trimmed = String(cell || '').trim();
  const match = /^([A-Z]+)([1-9][0-9]*)$/i.exec(trimmed);
  if (!match) throw new Error(`Invalid Excel range: ${cell}`);

  const column = [...match[1].toUpperCase()].reduce(
    (value, char) => value * 26 + char.charCodeAt(0) - 64,
    0
  );

  return { row: Number(match[2]) - 1, column: column - 1 };
}

function parseRange(rangeInput) {
  const raw = String(rangeInput || '').trim();
  if (!raw) return null;

  if (/^\d+$/.test(raw)) {
    return { type: 'rowOffset', startRow: Number(raw) };
  }

  const normalized = raw.includes('!') ? raw.slice(raw.indexOf('!') + 1) : raw;
  const parts = normalized.split(':');
  if (parts.length > 2) {
    throw new Error(`Invalid Excel range: ${rangeInput}`);
  }

  const start = cellPosition(parts[0]);
  const end = parts.length === 2 ? cellPosition(parts[1]) : start;
  if (start.row > end.row || start.column > end.column) {
    throw new Error(`Invalid Excel range: ${rangeInput}`);
  }

  return { type: 'bounds', start, end };
}

function normalizeCellValue(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;

    const isUtcMidnight =
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0;

    return isUtcMidnight
      ? value.toISOString().slice(0, 10)
      : value.toISOString();
  }

  return value;
}

function isEmptyRow(row) {
  return (
    !Array.isArray(row) ||
    row.every((cell) => cell === null || cell === undefined || cell === '')
  );
}

function buildHeaderKeys(headerRow) {
  const usedKeys = new Set();
  let emptyCount = 0;

  return headerRow.map((header) => {
    const normalized = normalizeCellValue(header);
    const hasHeader =
      normalized !== null && normalized !== undefined && normalized !== '';

    if (!hasHeader) {
      let key = emptyCount === 0 ? '__EMPTY' : `__EMPTY_${emptyCount}`;
      emptyCount += 1;
      while (usedKeys.has(key)) {
        key = `__EMPTY_${emptyCount}`;
        emptyCount += 1;
      }
      usedKeys.add(key);
      return key;
    }

    const baseKey = String(normalized);
    if (!usedKeys.has(baseKey)) {
      usedKeys.add(baseKey);
      return baseKey;
    }

    let suffix = 1;
    let uniqueKey = `${baseKey}_${suffix}`;
    while (usedKeys.has(uniqueKey)) {
      suffix += 1;
      uniqueKey = `${baseKey}_${suffix}`;
    }
    usedKeys.add(uniqueKey);
    return uniqueKey;
  });
}

function sliceRows(rows, rangeSpec) {
  if (!rangeSpec) return rows;
  if (rangeSpec.type === 'rowOffset') {
    return rows.slice(rangeSpec.startRow);
  }

  const { start, end } = rangeSpec;
  return rows
    .slice(start.row, end.row + 1)
    .map((row) => row.slice(start.column, end.column + 1));
}

export default async function readExcel(
  file,
  item = {},
  withHeaders = false,
  filePath = ''
) {
  const resolvedPath = filePath || item.filePath || '';
  if (isLegacyXlsFilePath(resolvedPath)) {
    throw new Error(LEGACY_XLS_ERROR);
  }

  let names;
  let rows;
  try {
    names = await readSheetNames(file);
    const requested = (item.xlsSheet || '').trim();
    rows = await readXlsxFile(file, {
      sheet: names.includes(requested) ? requested : 1,
    });
  } catch (error) {
    const message = String(error?.message || '');
    if (
      /invalid zip|invalid signature|end of central directory/i.test(message)
    ) {
      throw new Error(LEGACY_XLS_ERROR);
    }
    throw error;
  }

  const rangeSpec = parseRange(item.xlsRange);
  const selected = sliceRows(rows, rangeSpec).map((row) =>
    row.map(normalizeCellValue)
  );

  if (!withHeaders) {
    return selected.map((row) => (isEmptyRow(row) ? [] : row));
  }

  let headerIndex = 0;
  if (!rangeSpec) {
    headerIndex = selected.findIndex((row) => !isEmptyRow(row));
    if (headerIndex === -1) return [];
  } else if (!selected.length) {
    return [];
  }

  const headers = buildHeaderKeys(selected[headerIndex]);
  const dataRows = selected.slice(headerIndex + 1);

  return dataRows
    .filter((row) => !isEmptyRow(row))
    .map((row) => {
      const entry = {};
      headers.forEach((key, index) => {
        if (row[index] !== null && row[index] !== undefined) {
          entry[key] = row[index];
        }
      });
      return entry;
    });
}
