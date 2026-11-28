import readXlsxFile, { readSheetNames } from 'read-excel-file';

function cellPosition(cell) {
  const match = /^([A-Z]+)([1-9][0-9]*)$/i.exec(cell);
  if (!match) throw new Error(`Invalid Excel range: ${cell}`);
  const column = [...match[1].toUpperCase()].reduce(
    (value, char) => value * 26 + char.charCodeAt(0) - 64,
    0
  );
  return { row: Number(match[2]) - 1, column: column - 1 };
}

export default async function readExcel(file, item, withHeaders) {
  const names = await readSheetNames(file);
  const requested = (item.xlsSheet || '').trim();
  const rows = await readXlsxFile(file, {
    sheet: names.includes(requested) ? requested : 1,
  });
  let selected = rows;
  if (item.xlsRange) {
    const [startCell, endCell] = item.xlsRange.split(':');
    const start = cellPosition(startCell);
    const end = endCell ? cellPosition(endCell) : start;
    selected = rows
      .slice(start.row, end.row + 1)
      .map((row) => row.slice(start.column, end.column + 1));
  }
  if (!withHeaders || !selected.length) return selected;
  const [headers, ...data] = selected;
  return data.map((row) => {
    const entry = {};
    headers.forEach((header, index) => {
      if (row[index] != null)
        entry[header || `__EMPTY${index || ''}`] = row[index];
    });
    return entry;
  });
}
