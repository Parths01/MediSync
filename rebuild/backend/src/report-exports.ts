// Fixed, bounded, aggregate-only document output. No user-supplied file name,
// content, formula, external link or executable workbook feature.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { crc32 } from "node:zlib";

export type ReportCell = string | number | null;
export type ReportRows = ReportCell[][];
function validate(rows: ReportRows) {
  if (
    rows.length > 400 ||
    rows.some(
      (r) =>
        r.length > 6 ||
        r.some(
          (v) =>
            v !== null &&
            (typeof v === "string"
              ? v.length > 120 || /[\r\n\0]/.test(v) || /^[\s]*[=+@-]/.test(v)
              : typeof v !== "number" || !Number.isFinite(v) || v < 0),
        ),
    )
  )
    throw Error("Bounded aggregate report output refused");
}
export function reportCsv(rows: ReportRows): Buffer {
  validate(rows);
  const csv =
    rows
      .map((r) =>
        r
          .map((c) =>
            typeof c === "number"
              ? String(c)
              : c === null
                ? ""
                : '"' + c.replaceAll('"', '""') + '"',
          )
          .join(","),
      )
      .join("\r\n") + "\r\n";
  return Buffer.from(csv, "utf8");
}
export async function reportPdf(rows: ReportRows): Promise<Buffer> {
  validate(rows);
  const doc = await PDFDocument.create();
  doc.setTitle("MediSync synthetic aggregate report");
  const regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595.28, 841.89]),
    y = 785;
  const start = () => {
    page.drawText("MediSync | Synthetic aggregate report", {
      x: 42,
      y: 810,
      size: 14,
      font: bold,
      color: rgb(0.08, 0.27, 0.3),
    });
    page.drawText(
      "Demo data only. No identity, clinical values or real service claims.",
      { x: 42, y: 792, size: 9, font: regular },
    );
    y = 765;
  };
  start();
  for (const row of rows) {
    if (y < 48) {
      page = doc.addPage([595.28, 841.89]);
      start();
    }
    const cells = row.map((c) => (c === null ? "Not recorded" : String(c)));
    const label = cells.slice(0, 2).join("  |  "),
      value = cells.slice(2).join("  |  ");
    page.drawText(label, { x: 42, y, size: 9, font: regular, maxWidth: 360 });
    page.drawText(value, { x: 408, y, size: 9, font: bold, maxWidth: 145 });
    y -= 18;
  }
  return Buffer.from(await doc.save());
}
const enc = (s: string) => Buffer.from(s, "utf8");
const xml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
const decl = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
// Native Node CRC-32 and store-only ZIP (no compression/bomb behavior). A
// fixed five-part SpreadsheetML package per ECMA-376 / Office Open XML.
// No arbitrary paths, input archives, macros, external relationships or URLs.
function storeZip(parts: readonly [name: string, data: Buffer][]): Buffer {
  const local: Buffer[] = [],
    central: Buffer[] = [];
  let offset = 0,
    centralLength = 0;
  for (const [path, data] of parts) {
    const name = enc(path),
      checksum = crc32(data);
    if (data.length > 1024 * 1024 || name.length > 255)
      throw Error("Workbook part limit");
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0x21, 12); // DOS 1980-01-01, deterministic.
    lh.writeUInt32LE(checksum, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    local.push(lh, name, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0x21, 14);
    ch.writeUInt32LE(checksum, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    centralLength += ch.length + name.length;
    offset += lh.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(centralLength, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
export function reportXlsx(rows: ReportRows): Buffer {
  validate(rows);
  const records = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((v, j) => {
            const ref = String.fromCharCode(65 + j) + (i + 1);
            if (v === null) return '<c r="' + ref + '"/>';
            if (typeof v === "number")
              return '<c r="' + ref + '" t="n"><v>' + v + "</v></c>";
            return (
              '<c r="' +
              ref +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              xml(v) +
              "</t></is></c>"
            );
          })
          .join("") +
        "</row>",
    )
    .join("");
  return storeZip([
    [
      "[Content_Types].xml",
      enc(
        decl +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      ),
    ],
    [
      "_rels/.rels",
      enc(
        decl +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
    ],
    [
      "xl/workbook.xml",
      enc(
        decl +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Synthetic report" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
    ],
    [
      "xl/_rels/workbook.xml.rels",
      enc(
        decl +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
    ],
    [
      "xl/worksheets/sheet1.xml",
      enc(
        decl +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
          records +
          "</sheetData></worksheet>",
      ),
    ],
  ]);
}
