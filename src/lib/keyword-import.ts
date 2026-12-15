import * as XLSX from 'xlsx';
import { MAX_KEYWORDS, MAX_KEYWORD_LENGTH, normalizeKeywords } from './rank-input';

export const MAX_IMPORT_FILE_SIZE = 10 * 1024 * 1024;
const MAX_IMPORT_ROWS = 100001;
const MAX_IMPORT_COLUMNS = 256;

export function parseKeywordFile(fileName: string, contents: ArrayBuffer) {
  if (!/\.(?:xlsx?|csv)$/i.test(fileName)) throw new Error('Choose an XLS, XLSX, or CSV file.');
  if (!contents.byteLength || contents.byteLength > MAX_IMPORT_FILE_SIZE) {
    throw new Error('Choose a nonempty file up to 10 MB.');
  }
  const workbook = XLSX.read(contents, {type: 'array', raw: true, cellDates: true,
    cellFormula: false, cellHTML: false, sheetRows: MAX_IMPORT_ROWS + 1, sheets: 0});
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!worksheet?.['!ref']) throw new Error('No spreadsheet rows were found.');
  const bounds = XLSX.utils.decode_range(worksheet['!ref']);
  if (bounds.e.c - bounds.s.c + 1 > MAX_IMPORT_COLUMNS || bounds.e.r - bounds.s.r + 1 > MAX_IMPORT_ROWS) {
    throw new Error('The first sheet has too many rows or columns. Narrow it to the keyword columns.');
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {header: 1, blankrows: true, defval: ''})
    .map((row) => row.map((cell) => cell instanceof Date && !isNaN(cell.valueOf())
      ? cell.toISOString().slice(0, 10) : String(cell ?? '').trim()));
  const first = rows.findIndex((row) => row.some(Boolean));
  if (first < 0) throw new Error('The first sheet is empty.');
  const headers = Array.from({length: bounds.e.c - bounds.s.c + 1},
    (_, index) => rows[first][index] || `Column ${index + 1}`);
  return {fileName, headers, rows: rows.slice(first), totalRows: rows.length - first};
}

export function keywordColumn(sheet: ReturnType<typeof parseKeywordFile>, column: number, hasHeader: boolean) {
  if (!Number.isInteger(column) || column < 0 || column >= sheet.headers.length) return [];
  return normalizeKeywords(sheet.rows.slice(hasHeader ? 1 : 0).map((row) => row[column] ?? ''));
}

export function validateImportedKeywords(keywords: string[]) {
  if (!keywords.length) throw new Error('No keywords were found in the selected column.');
  if (keywords.length > MAX_KEYWORDS) throw new Error(`This column contains ${keywords.length} keywords. Import up to ${MAX_KEYWORDS} in one batch.`);
  if (keywords.some((keyword) => keyword.length > MAX_KEYWORD_LENGTH)) {
    throw new Error(`Each keyword must be ${MAX_KEYWORD_LENGTH} characters or fewer.`);
  }
}
