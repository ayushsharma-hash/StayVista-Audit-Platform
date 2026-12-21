import { strFromU8, unzipSync } from "fflate";

/**
 * Minimal .xlsx reader for the checklist upload. Reads sheet names and cell text only
 * (shared strings, inline strings and plain values). No formulas are evaluated.
 */

export interface SheetRows {
  name: string;
  hidden: boolean;
  /** rows[r][c]: 0-based, text trimmed, "" for empty cells. Row numbers are r + 1. */
  rows: string[][];
}

const MAX_BYTES = 10 * 1024 * 1024;

function xml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The file is not a valid Excel workbook.");
  return doc;
}

function byTag(node: Document | Element, tag: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", tag));
}

function colIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function readXlsx(file: File): Promise<SheetRows[]> {
  if (file.size > MAX_BYTES) throw new Error("The file is larger than 10 MB.");
  const buf = new Uint8Array(await file.arrayBuffer());
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(buf, { filter: (f) => f.name.startsWith("xl/") && f.name.endsWith(".xml") || f.name.endsWith(".rels") });
  } catch {
    throw new Error("The file could not be opened. Save it as .xlsx and try again.");
  }
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : undefined);

  const workbook = read("xl/workbook.xml");
  const rels = read("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("This is not an .xlsx workbook.");

  const shared: string[] = [];
  const sst = read("xl/sharedStrings.xml");
  if (sst) {
    for (const si of byTag(xml(sst), "si")) shared.push(byTag(si, "t").map((t) => t.textContent ?? "").join(""));
  }

  const relTargets = new Map<string, string>();
  for (const r of byTag(xml(rels), "Relationship")) {
    const target = r.getAttribute("Target") ?? "";
    relTargets.set(r.getAttribute("Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }

  const sheets: SheetRows[] = [];
  for (const s of byTag(xml(workbook), "sheet")) {
    const name = s.getAttribute("name") ?? "";
    const rid = s.getAttribute("r:id") ?? Array.from(s.attributes).find((a) => a.name.endsWith(":id"))?.value ?? "";
    const path = relTargets.get(rid);
    const body = path ? read(path) : undefined;
    const rows: string[][] = [];
    if (body) {
      for (const row of byTag(xml(body), "row")) {
        const r = Number(row.getAttribute("r")) - 1;
        if (r < 0 || r > 20000) continue;
        const cells: string[] = rows[r] ?? [];
        for (const c of byTag(row, "c")) {
          const ci = colIndex(c.getAttribute("r") ?? "A");
          if (ci < 0 || ci > 50) continue;
          const t = c.getAttribute("t");
          let v = "";
          if (t === "s") v = shared[Number(byTag(c, "v")[0]?.textContent ?? -1)] ?? "";
          else if (t === "inlineStr") v = byTag(c, "t").map((x) => x.textContent ?? "").join("");
          else v = byTag(c, "v")[0]?.textContent ?? "";
          cells[ci] = v.trim();
        }
        rows[r] = cells;
      }
    }
    const width = Math.max(0, ...rows.filter(Boolean).map((r) => r.length));
    sheets.push({
      name,
      hidden: (s.getAttribute("state") ?? "visible") !== "visible",
      rows: Array.from({ length: rows.length }, (_, i) => Array.from({ length: width }, (_, j) => rows[i]?.[j] ?? "")),
    });
  }
  return sheets;
}
