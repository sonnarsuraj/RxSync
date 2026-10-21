/**
 * Browser-only file → rows parsing for the bulk medicine importer. Entirely
 * client-side (FileReader/ArrayBuffer) — no upload/storage of the raw file,
 * consistent with the rest of this being a lean pilot-scale tool.
 */

export class ImportParseError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export type ParsedSheet = {
  headers: string[];
  rows: Record<string, unknown>[];
};

const MAX_IMPORT_ROWS = 5000;
// A legitimate multi-thousand-row catalog export is a few MB at most — this is
// mainly a guard against a maliciously/accidentally huge upload (e.g. a zip-bomb-
// style .xlsx that decompresses far past its download size) hanging the tab, since
// parsing is entirely client-side with no server-side size limit in front of it.
const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
// Real field values are at most a few hundred characters (enforced by
// medicineSchema); this is a much looser pre-validation cap so one absurd cell
// (Excel allows ~32k chars) can't bloat matching/preview rendering before that
// check ever runs.
const MAX_CELL_LENGTH = 5000;

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheet> {
  if (file.size > MAX_FILE_SIZE_BYTES) throw new ImportParseError("fileTooLarge");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return parseCsv(file);
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return parseExcel(file);
  throw new ImportParseError("unsupportedFileType");
}

async function parseExcel(file: File): Promise<ParsedSheet> {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  
  let workbook;
  try {
    workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  } catch {
    throw new ImportParseError("unreadableFile");
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new ImportParseError("emptyFile");
  }

  // Find the first sheet that actually has a range (data)
  const sheetName = workbook.SheetNames.find((name) => {
    const sheet = workbook.Sheets[name];
    if (!sheet || !sheet["!ref"]) return false;
    try {
      const range = XLSX.utils.decode_range(sheet["!ref"]);
      return range.e.r >= range.s.r;
    } catch {
      return false;
    }
  }) ?? workbook.SheetNames[0];

  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) throw new ImportParseError("emptyFile");

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: null });
  const rows = rawRows.map(row => row.map(cellToPrimitive));

  return rowsToSheet(rows);
}

function cellToPrimitive(cell: unknown): string | number | null {
  if (cell === null || cell === undefined || cell === "") return null;
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  if (typeof cell === "number" || typeof cell === "string") return cell;
  return String(cell);
}

async function parseCsv(file: File): Promise<ParsedSheet> {
  const Papa = (await import("papaparse")).default;
  const text = await file.text();
  if (text.trim() === "") throw new ImportParseError("emptyFile");
  const result = Papa.parse<string[]>(text, { skipEmptyLines: true });
  if (result.data.length === 0) throw new ImportParseError("unreadableFile");
  return rowsToSheet(result.data as unknown[][]);
}

function truncateCell(cell: unknown): unknown {
  if (typeof cell !== "string") return cell;
  return cell.length > MAX_CELL_LENGTH ? cell.slice(0, MAX_CELL_LENGTH) : cell;
}

function rowsToSheet(rows: unknown[][]): ParsedSheet {
  if (rows.length === 0) throw new ImportParseError("emptyFile");

  const headers = dedupeHeaders(
    rows[0].map((cell, index) => {
      const label = cell === null || cell === undefined ? "" : String(truncateCell(cell)).trim();
      return label || `Column ${index + 1}`;
    }),
  );

  const isBlankRow = (row: unknown[]) =>
    row.every((cell) => cell === null || cell === undefined || String(cell).trim() === "");

  const dataRows = rows.slice(1).filter((row) => !isBlankRow(row));
  if (dataRows.length === 0) throw new ImportParseError("noDataRows");
  if (dataRows.length > MAX_IMPORT_ROWS) throw new ImportParseError("tooManyRows");

  const objectRows = dataRows.map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      obj[header] = truncateCell(row[index] ?? null);
    });
    return obj;
  });

  return { headers, rows: objectRows };
}

/** "Name" + "Name" -> "Name", "Name (2)" so a repeated header doesn't silently clobber a column. */
function dedupeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((header) => {
    const count = (seen.get(header) ?? 0) + 1;
    seen.set(header, count);
    return count === 1 ? header : `${header} (${count})`;
  });
}

/**
 * Rows pasted straight from Excel / Google Sheets (tab-separated) or a CSV snippet, in a text box. Same rules and
 * limits as an uploaded file: the first line is the header row.
 */
export async function parsePastedText(text: string): Promise<ParsedSheet> {
  if (text.trim() === "") throw new ImportParseError("emptyFile");
  const Papa = (await import("papaparse")).default;
  const delimiter = text.includes("\t") ? "\t" : undefined; // sheets always paste tabs; otherwise let Papa guess , ; |
  const result = Papa.parse<string[]>(text, { skipEmptyLines: true, delimiter });
  if (result.data.length === 0) throw new ImportParseError("unreadableFile");
  return rowsToSheet(result.data as unknown[][]);
}
