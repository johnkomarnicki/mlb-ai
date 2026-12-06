import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";

// Minimal streaming CSV reader for nflverse release files. Handles quoted
// fields (nflverse quotes headshot URLs and some names), gzip sources, and
// local file paths (used by the offline backtest via NFL_DATA_DIR).
//
// Rows are yielded as plain objects containing only the requested columns,
// which keeps memory flat when reading the ~370-column play-by-play file.

export type CsvRow = Record<string, string>;

async function openStream(source: string): Promise<ReadableStream<Uint8Array>> {
  if (source.startsWith("/") || source.startsWith("file:")) {
    const path = source.replace(/^file:\/\//, "");
    if (!existsSync(path)) throw new Error(`CSV source not found: ${path}`);
    return Readable.toWeb(createReadStream(path)) as unknown as ReadableStream<Uint8Array>;
  }
  const res = await fetch(source, { redirect: "follow" });
  if (!res.ok || !res.body) {
    throw new Error(`Failed to fetch ${source}: ${res.status} ${res.statusText}`);
  }
  return res.body as ReadableStream<Uint8Array>;
}

export async function* readCsv(
  source: string,
  columns?: readonly string[]
): AsyncGenerator<CsvRow> {
  let stream = await openStream(source);
  if (source.endsWith(".gz")) {
    stream = stream.pipeThrough(new DecompressionStream("gzip") as any);
  }
  const reader = stream.pipeThrough(new TextDecoderStream() as any).getReader() as ReadableStreamDefaultReader<string>;

  let header: string[] | null = null;
  let picks: [number, string][] = [];

  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let quotePending = false;

  const emit = (): CsvRow | null => {
    if (!header) {
      header = row;
      const wanted = columns ? new Set(columns) : null;
      picks = header
        .map((name, idx) => [idx, name] as [number, string])
        .filter(([, name]) => !wanted || wanted.has(name));
      return null;
    }
    if (row.length === 1 && row[0] === "") return null; // blank line
    const out: CsvRow = {};
    for (const [idx, name] of picks) out[name] = row[idx] ?? "";
    return out;
  };

  while (true) {
    const { value: chunk, done } = await reader.read();
    if (done) break;
    let start = 0; // start of the unquoted run being accumulated in this chunk
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk.charCodeAt(i);
      if (inQuotes) {
        if (quotePending) {
          quotePending = false;
          if (c === 34) {
            field += '"';
            start = i + 1;
            continue;
          }
          inQuotes = false;
          start = i;
          // fall through: this char is handled as unquoted
        } else {
          if (c === 34) {
            field += chunk.slice(start, i);
            quotePending = true;
            start = i + 1;
          }
          continue;
        }
      }
      if (c === 44 /* , */) {
        field += chunk.slice(start, i);
        row.push(field);
        field = "";
        start = i + 1;
      } else if (c === 10 /* \n */) {
        field += chunk.slice(start, i);
        if (field.endsWith("\r")) field = field.slice(0, -1);
        row.push(field);
        field = "";
        const out = emit();
        row = [];
        start = i + 1;
        if (out) yield out;
      } else if (c === 34 /* " */ && field === "" && i === start) {
        inQuotes = true;
        start = i + 1;
      }
    }
    if (inQuotes && !quotePending) field += chunk.slice(start);
    else if (!inQuotes) field += chunk.slice(start);
  }
  if (field !== "" || row.length) {
    row.push(field);
    const out = emit();
    if (out) yield out;
  }
}

export async function loadCsv(
  source: string,
  columns?: readonly string[],
  filter?: (row: CsvRow) => boolean
): Promise<CsvRow[]> {
  const rows: CsvRow[] = [];
  for await (const row of readCsv(source, columns)) {
    if (!filter || filter(row)) rows.push(row);
  }
  return rows;
}

export function num(v: string | undefined): number | null {
  if (v == null || v === "" || v === "NA") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function flag(v: string | undefined): boolean {
  return v === "1" || v === "1.0" || v === "TRUE" || v === "true";
}
