import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFFont, type PDFPage } from 'https://esm.sh/pdf-lib@1.17.1';
import {
  baseHeaders,
  createServiceClient,
  fetchStatementData,
  jsonResponse,
  logStatementAccess,
  resolveStatementLink,
  type StatementData,
  type StatementScheduleRow,
} from '../_shared/amortizationStatements.ts';

const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const MARGIN_X = 20;
const MARGIN_BOTTOM = 24;

function formatCurrency(value: number): string {
  return `MWK ${Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    useGrouping: true,
  })}`;
}

function formatDate(value: string | null): string {
  if (!value) return 'N/A';
  const date = new Date(value);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatCompact(value: number): string {
  return `MWK ${new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number(value || 0))}`;
}

function drawTextRight(page: PDFPage, text: string, xRight: number, y: number, font: PDFFont, size: number, color = rgb(0.1, 0.12, 0.16)) {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, {
    x: xRight - width,
    y,
    size,
    font,
    color,
  });
}

async function tryLoadLogo(pdfDoc: PDFDocument): Promise<PDFImage | null> {
  const configured = Deno.env.get('LOGO_URL')?.trim();
  const publicAppUrl = (Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('BASE_URL') || '').replace(/\/$/, '');

  const candidates = [
    configured,
    publicAppUrl ? `${publicAppUrl}/img/Platinum%20Finance%20LTD%20Logo.png` : '',
    'https://platinumfinancelimited.com/img/Platinum%20Finance%20LTD%20Logo.png',
  ].filter(Boolean) as string[];

  for (const url of candidates) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;

      const contentType = response.headers.get('content-type') || '';
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (contentType.includes('png')) {
        return await pdfDoc.embedPng(bytes);
      }
      if (contentType.includes('jpeg') || contentType.includes('jpg')) {
        return await pdfDoc.embedJpg(bytes);
      }

      try {
        return await pdfDoc.embedPng(bytes);
      } catch {
        return await pdfDoc.embedJpg(bytes);
      }
    } catch {
      // Try next candidate.
    }
  }

  return null;
}

function drawHeader(page: PDFPage, fonts: { regular: PDFFont; bold: PDFFont }, statement: StatementData, logo: PDFImage | null) {
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - 110,
    width: PAGE_WIDTH,
    height: 110,
    color: rgb(0.04, 0.15, 0.36),
  });

  const topY = PAGE_HEIGHT - 46;

  if (logo) {
    const scaled = logo.scale(0.22);
    const logoW = Math.min(110, scaled.width);
    const logoH = (scaled.height / scaled.width) * logoW;
    page.drawImage(logo, {
      x: MARGIN_X,
      y: PAGE_HEIGHT - 94,
      width: logoW,
      height: logoH,
    });
  } else {
    page.drawRectangle({
      x: MARGIN_X,
      y: PAGE_HEIGHT - 88,
      width: 60,
      height: 60,
      color: rgb(0.1, 0.25, 0.56),
    });
    page.drawText('PF', {
      x: MARGIN_X + 17,
      y: PAGE_HEIGHT - 56,
      font: fonts.bold,
      size: 22,
      color: rgb(0.9, 0.96, 1),
    });
  }

  page.drawText('Platinum Finance Limited', {
    x: MARGIN_X + 128,
    y: topY,
    font: fonts.bold,
    size: 20,
    color: rgb(0.94, 0.97, 1),
  });

  page.drawText('Loan Amortization Statement', {
    x: MARGIN_X + 128,
    y: topY - 24,
    font: fonts.regular,
    size: 12,
    color: rgb(0.74, 0.83, 0.97),
  });

  const rightX = PAGE_WIDTH - MARGIN_X;
  drawTextRight(page, `Loan No: ${statement.loan_number}`, rightX, topY - 1, fonts.bold, 11, rgb(0.92, 0.97, 1));
  drawTextRight(
    page,
    `Generated: ${new Date().toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })}`,
    rightX,
    topY - 23,
    fonts.regular,
    10,
    rgb(0.79, 0.88, 0.98),
  );
}

function drawSummary(page: PDFPage, fonts: { regular: PDFFont; bold: PDFFont }, statement: StatementData) {
  const contentTop = PAGE_HEIGHT - 134;

  page.drawText(`Client: ${statement.client_name}`, {
    x: MARGIN_X,
    y: contentTop,
    font: fonts.bold,
    size: 12,
    color: rgb(0.09, 0.12, 0.18),
  });

  page.drawText('Figures are in Malawi Kwacha (MWK).', {
    x: PAGE_WIDTH - 265,
    y: contentTop,
    font: fonts.regular,
    size: 10,
    color: rgb(0.38, 0.43, 0.52),
  });

  const cards = [
    { label: 'Total Amount', value: formatCurrency(statement.summary.total_amount), accent: rgb(0.9, 0.95, 1) },
    { label: 'Outstanding', value: formatCurrency(statement.summary.total_outstanding), accent: rgb(0.95, 0.95, 0.99) },
    { label: 'Accrued Penalties', value: formatCurrency(statement.summary.accrued_penalties), accent: rgb(1, 0.95, 0.89) },
    { label: 'Total Paid', value: formatCurrency(statement.summary.total_paid), accent: rgb(0.91, 0.98, 0.93) },
    { label: 'Monthly Payment', value: formatCurrency(statement.summary.monthly_payment), accent: rgb(0.91, 0.97, 0.98) },
    { label: 'Portfolio Snapshot', value: formatCompact(statement.summary.total_outstanding), accent: rgb(0.96, 0.94, 1) },
  ];

  const cardGap = 12;
  const cardW = (PAGE_WIDTH - MARGIN_X * 2 - cardGap * 2) / 3;
  const cardH = 72;

  cards.forEach((card, index) => {
    const row = Math.floor(index / 3);
    const col = index % 3;
    const x = MARGIN_X + col * (cardW + cardGap);
    const y = contentTop - 20 - row * (cardH + 10);

    page.drawRectangle({
      x,
      y: y - cardH,
      width: cardW,
      height: cardH,
      color: card.accent,
      borderColor: rgb(0.86, 0.89, 0.95),
      borderWidth: 0.8,
    });

    page.drawText(card.label, {
      x: x + 12,
      y: y - 24,
      font: fonts.regular,
      size: 9,
      color: rgb(0.36, 0.42, 0.52),
    });

    page.drawText(card.value, {
      x: x + 12,
      y: y - 48,
      font: fonts.bold,
      size: 14,
      color: rgb(0.08, 0.12, 0.17),
    });
  });

  return contentTop - 20 - 2 * (cardH + 10);
}

function drawTableHeader(page: PDFPage, fonts: { regular: PDFFont; bold: PDFFont }, y: number, columns: Array<{ key: string; label: string; width: number; align?: 'left' | 'right' }>) {
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 22,
    width: PAGE_WIDTH - MARGIN_X * 2,
    height: 22,
    color: rgb(0.08, 0.16, 0.34),
  });

  let cursorX = MARGIN_X;
  columns.forEach((col) => {
    const textY = y - 15;
    if (col.align === 'right') {
      drawTextRight(page, col.label, cursorX + col.width - 6, textY, fonts.bold, 8, rgb(0.95, 0.98, 1));
    } else {
      page.drawText(col.label, {
        x: cursorX + 6,
        y: textY,
        size: 8,
        font: fonts.bold,
        color: rgb(0.95, 0.98, 1),
      });
    }
    cursorX += col.width;
  });
}

function drawScheduleTable(pdfDoc: PDFDocument, fonts: { regular: PDFFont; bold: PDFFont }, rows: StatementScheduleRow[]) {
  const columns: Array<{ key: string; label: string; width: number; align?: 'left' | 'right' }> = [
    { key: 'num', label: '#', width: 30 },
    { key: 'due', label: 'Due Date', width: 75 },
    { key: 'principal', label: 'Principal', width: 102, align: 'right' },
    { key: 'interest', label: 'Interest', width: 94, align: 'right' },
    { key: 'penalty', label: 'Penalty', width: 90, align: 'right' },
    { key: 'total', label: 'Installment', width: 102, align: 'right' },
    { key: 'paid', label: 'Paid', width: 95, align: 'right' },
    { key: 'status', label: 'Status', width: 70 },
    { key: 'balance', label: 'Balance', width: 124, align: 'right' },
  ];

  const rowHeight = 20;
  const tableTopStart = PAGE_HEIGHT - 34;
  let currentPage = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = tableTopStart;

  currentPage.drawText('Detailed Repayment Schedule', {
    x: MARGIN_X,
    y,
    font: fonts.bold,
    size: 13,
    color: rgb(0.08, 0.12, 0.18),
  });
  y -= 12;

  drawTableHeader(currentPage, fonts, y, columns);
  y -= 24;

  rows.forEach((row, index) => {
    if (y < MARGIN_BOTTOM + rowHeight) {
      currentPage = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = tableTopStart;
      currentPage.drawText('Detailed Repayment Schedule (continued)', {
        x: MARGIN_X,
        y,
        font: fonts.bold,
        size: 13,
        color: rgb(0.08, 0.12, 0.18),
      });
      y -= 12;
      drawTableHeader(currentPage, fonts, y, columns);
      y -= 24;
    }

    const rowColor = index % 2 === 0 ? rgb(0.985, 0.99, 1) : rgb(0.95, 0.965, 0.99);
    currentPage.drawRectangle({
      x: MARGIN_X,
      y: y - rowHeight + 3,
      width: PAGE_WIDTH - MARGIN_X * 2,
      height: rowHeight,
      color: rowColor,
      borderColor: rgb(0.9, 0.93, 0.97),
      borderWidth: 0.4,
    });

    const values: Record<string, string> = {
      num: String(row.payment_number),
      due: formatDate(row.due_date),
      principal: formatCurrency(row.principal_amount),
      interest: formatCurrency(row.interest_amount),
      penalty: formatCurrency(row.penalty_amount),
      total: formatCurrency(row.total_amount),
      paid: formatCurrency(row.paid_amount),
      status: row.status,
      balance: formatCurrency(row.balance_after_payment),
    };

    let cursorX = MARGIN_X;
    columns.forEach((col) => {
      const text = values[col.key] || '';
      const textY = y - 11;
      const color = col.key === 'penalty' ? rgb(0.66, 0.4, 0.08) : rgb(0.11, 0.14, 0.2);

      if (col.align === 'right') {
        drawTextRight(currentPage, text, cursorX + col.width - 6, textY, fonts.regular, 7.4, color);
      } else {
        currentPage.drawText(text, {
          x: cursorX + 6,
          y: textY,
          size: 7.4,
          font: fonts.regular,
          color,
        });
      }
      cursorX += col.width;
    });

    y -= rowHeight;
  });
}

function drawFooters(pdfDoc: PDFDocument, fonts: { regular: PDFFont }) {
  const pages = pdfDoc.getPages();
  pages.forEach((page, index) => {
    const pageNumber = index + 1;
    const total = pages.length;

    page.drawLine({
      start: { x: MARGIN_X, y: 18 },
      end: { x: PAGE_WIDTH - MARGIN_X, y: 18 },
      thickness: 0.6,
      color: rgb(0.84, 0.87, 0.92),
    });

    page.drawText('Platinum Finance Limited • Confidential Loan Statement', {
      x: MARGIN_X,
      y: 8,
      font: fonts.regular,
      size: 8,
      color: rgb(0.45, 0.5, 0.58),
    });

    drawTextRight(page, `Page ${pageNumber} of ${total}`, PAGE_WIDTH - MARGIN_X, 8, fonts.regular, 8, rgb(0.45, 0.5, 0.58));
  });
}

async function buildStatementPdf(statement: StatementData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const logo = await tryLoadLogo(pdfDoc);

  const coverPage = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const fonts = { regular, bold };

  drawHeader(coverPage, fonts, statement, logo);
  const summaryBottomY = drawSummary(coverPage, fonts, statement);

  coverPage.drawText(`Term: ${statement.summary.term_months} months`, {
    x: MARGIN_X,
    y: summaryBottomY - 14,
    font: regular,
    size: 10,
    color: rgb(0.28, 0.34, 0.43),
  });
  coverPage.drawText(`Interest Rate: ${statement.summary.interest_rate}%`, {
    x: MARGIN_X + 170,
    y: summaryBottomY - 14,
    font: regular,
    size: 10,
    color: rgb(0.28, 0.34, 0.43),
  });
  coverPage.drawText(`Next Payment Date: ${formatDate(statement.summary.next_payment_date)}`, {
    x: MARGIN_X + 320,
    y: summaryBottomY - 14,
    font: regular,
    size: 10,
    color: rgb(0.28, 0.34, 0.43),
  });

  drawScheduleTable(pdfDoc, fonts, statement.schedule);
  drawFooters(pdfDoc, { regular });

  return await pdfDoc.save();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: baseHeaders() });
  }

  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, baseHeaders());
  }

  try {
    const token = new URL(req.url).searchParams.get('token')?.trim() || '';
    if (!token) {
      return jsonResponse({ error: 'Missing token', code: 'missing_token' }, 400, baseHeaders());
    }

    const adminClient = createServiceClient();
    const resolution = await resolveStatementLink(adminClient, token);

    if (!resolution.ok) {
      if (resolution.link && (resolution.reason === 'expired' || resolution.reason === 'revoked')) {
        await logStatementAccess(adminClient, resolution.link.id, 'expired_attempt', req);
      }
      const status = resolution.reason === 'invalid' ? 404 : 410;
      return jsonResponse(
        {
          error:
            resolution.reason === 'invalid'
              ? 'Invalid statement token'
              : resolution.reason === 'revoked'
              ? 'Statement link has been revoked'
              : 'Statement link has expired',
          code: resolution.reason,
        },
        status,
        baseHeaders(),
      );
    }

    const statement = await fetchStatementData(adminClient, resolution.link);
    const pdfBytes = await buildStatementPdf(statement);

    await adminClient
      .from('amortization_statement_links')
      .update({ last_accessed_at: new Date().toISOString() })
      .eq('id', resolution.link.id);

    await logStatementAccess(adminClient, resolution.link.id, 'pdf_download', req);

    const safeLoan = statement.loan_number.replace(/[^A-Za-z0-9_-]/g, '-');
    return new Response(pdfBytes, {
      status: 200,
      headers: {
        ...baseHeaders(),
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="amortization-statement-${safeLoan}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to generate PDF';
    return jsonResponse({ error: message }, 500, baseHeaders());
  }
});
