import PDFDocument from 'pdfkit';

/** Built-in PDF fonts have no ₹ glyph, so PDFs use the conventional "Rs." prefix. */
export function pdfMoney(value: string | number): string {
  const n = Number(value);
  const abs = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(n));
  return `${n < 0 ? '-' : ''}Rs. ${abs}`;
}

const INK = '#0f172a';
const MUTED = '#64748b';
const LINE = '#e2e8f0';
const ACCENT = '#0f766e';

export class ReportPdf {
  readonly doc: PDFKit.PDFDocument;
  private readonly left = 50;
  private readonly width: number;

  constructor(title: string, subtitle: string) {
    this.doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: title, Author: 'Walletwise' } });
    this.width = this.doc.page.width - 100;
    this.doc.fillColor(ACCENT).font('Helvetica-Bold').fontSize(10).text('WALLETWISE', this.left, 50, { characterSpacing: 1.5 });
    this.doc.moveDown(0.4).fillColor(INK).fontSize(20).text(title);
    this.doc.fillColor(MUTED).font('Helvetica').fontSize(10).text(subtitle);
    this.doc.moveDown(1);
  }

  heading(text: string): this {
    this.ensureSpace(60);
    this.doc.moveDown(0.6).fillColor(INK).font('Helvetica-Bold').fontSize(13).text(text, this.left);
    this.doc.moveDown(0.3);
    return this;
  }

  paragraph(text: string, color = INK): this {
    this.ensureSpace(30);
    this.doc.fillColor(color).font('Helvetica').fontSize(10).text(text, this.left, undefined, { width: this.width });
    this.doc.moveDown(0.3);
    return this;
  }

  bullets(items: string[]): this {
    for (const item of items) {
      this.ensureSpace(20);
      this.doc.fillColor(INK).font('Helvetica').fontSize(10).text(`•  ${item}`, this.left, undefined, { width: this.width });
    }
    this.doc.moveDown(0.3);
    return this;
  }

  /** Simple table; columns after the first are right-aligned (amounts). */
  table(headers: string[], rows: string[][], widths?: number[]): this {
    const cols = widths ?? [this.width * 0.4, ...headers.slice(1).map(() => (this.width * 0.6) / (headers.length - 1))];
    const drawRow = (cells: string[], bold = false) => {
      this.ensureSpace(22);
      const y = this.doc.y;
      let x = this.left;
      this.doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(bold ? MUTED : INK);
      cells.forEach((cell, i) => {
        this.doc.text(cell, x + 4, y + 5, { width: cols[i] - 8, align: i === 0 ? 'left' : 'right', lineBreak: false, ellipsis: true });
        x += cols[i];
      });
      this.doc.moveTo(this.left, y + 20).lineTo(this.left + this.width, y + 20).strokeColor(LINE).lineWidth(0.5).stroke();
      this.doc.y = y + 21;
      this.doc.x = this.left;
    };
    drawRow(headers, true);
    rows.forEach((r) => drawRow(r));
    this.doc.moveDown(0.6);
    return this;
  }

  keyValues(pairs: [string, string][]): this {
    return this.table(['Item', 'Amount'], pairs.map(([k, v]) => [k, v]), [this.width * 0.6, this.width * 0.4]);
  }

  footer(text: string): this {
    this.doc.moveDown(1);
    this.paragraph(text, MUTED);
    return this;
  }

  async toBuffer(): Promise<Buffer> {
    const chunks: Buffer[] = [];
    return new Promise((resolve, reject) => {
      this.doc.on('data', (c: Buffer) => chunks.push(c));
      this.doc.on('end', () => resolve(Buffer.concat(chunks)));
      this.doc.on('error', reject);
      this.doc.end();
    });
  }

  private ensureSpace(height: number): void {
    if (this.doc.y + height > this.doc.page.height - 60) {
      this.doc.addPage();
      this.doc.y = 50;
    }
  }
}
