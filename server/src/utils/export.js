import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

// Spreadsheet programs run text beginning with these as a formula.
const safeCell = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v ?? '');

export async function toXlsx(title, columns, rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(title.slice(0, 30));
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.header, width: c.width ?? 20 }));
  for (const row of rows) sheet.addRow(columns.map((c) => safeCell(c.value(row))));
  sheet.getRow(1).font = { bold: true };
  return Buffer.from(await book.xlsx.writeBuffer());
}

export function pdfBuffer(draw, options = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, ...options });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

// The built in PDF fonts have no rupee sign, so amounts are written with "Rs".
export function drawTable(doc, columns, rows) {
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const total = columns.reduce((n, c) => n + (c.width ?? 20), 0);
  const widths = columns.map((c) => ((c.width ?? 20) / total) * width);
  const line = (values, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
    const height = Math.max(...values.map((v, i) => doc.heightOfString(String(v ?? ''), { width: widths[i] - 6 }))) + 6;
    if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
    const y = doc.y;
    let x = doc.page.margins.left;
    values.forEach((v, i) => {
      doc.text(String(v ?? ''), x + 3, y + 3, { width: widths[i] - 6 });
      x += widths[i];
    });
    doc.moveTo(doc.page.margins.left, y + height).lineTo(doc.page.margins.left + width, y + height).strokeColor('#b9c2ce').stroke();
    doc.x = doc.page.margins.left;
    doc.y = y + height;
  };
  line(columns.map((c) => c.header), true);
  for (const row of rows) line(columns.map((c) => c.value(row)), false);
}

export const toPdf = (title, columns, rows, subtitle) =>
  pdfBuffer(
    (doc) => {
      doc.font('Helvetica-Bold').fontSize(14).text(title);
      if (subtitle) doc.font('Helvetica').fontSize(10).text(subtitle);
      doc.moveDown();
      drawTable(doc, columns, rows);
    },
    { layout: columns.length > 5 ? 'landscape' : 'portrait' },
  );

export async function sendReport(res, format, { title, subtitle, columns, rows }) {
  const pdf = format === 'pdf';
  const body = pdf ? await toPdf(title, columns, rows, subtitle) : await toXlsx(title, columns, rows);
  res.set({
    'Content-Type': pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${title.replace(/[^A-Za-z0-9]+/g, '-')}.${pdf ? 'pdf' : 'xlsx'}"`,
  });
  res.send(body);
}
