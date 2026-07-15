import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import writeExcelFile, { type SheetData } from 'write-excel-file/browser';
import { exportToCSV } from './utils';

export interface ReportData {
  title: string;
  dateRange: { from: string; to: string };
  summary?: Record<string, any>;
  tables?: Array<{
    title: string;
    headers: string[];
    rows: any[][];
  }>;
  data?: any[];
}

const PDF_THEME = {
  brandPrimary: [37, 84, 166] as const,
  brandPrimaryDark: [25, 56, 112] as const,
  textStrong: [17, 24, 39] as const,
  textMuted: [100, 116, 139] as const,
  border: [226, 232, 240] as const,
  rowAlt: [248, 250, 252] as const,
  white: [255, 255, 255] as const,
};

/**
 * Format currency value
 */
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * Format date
 */
function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return 'N/A';
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function setTextColor(doc: jsPDF, color: readonly [number, number, number]): void {
  doc.setTextColor(color[0], color[1], color[2]);
}

function setFillColor(doc: jsPDF, color: readonly [number, number, number]): void {
  doc.setFillColor(color[0], color[1], color[2]);
}

function setDrawColor(doc: jsPDF, color: readonly [number, number, number]): void {
  doc.setDrawColor(color[0], color[1], color[2]);
}

type ExcelCellValue = string | number | boolean | Date | null;

function toExcelCellValue(value: unknown): ExcelCellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return String(value);
}

function toExcelSheetData(headers: unknown[], rows: unknown[][]): SheetData {
  return [
    headers.map(toExcelCellValue),
    ...rows.map((row) => row.map(toExcelCellValue)),
  ];
}

function getExcelColumnWidths(headers: unknown[], rows: unknown[][]): Array<{ width: number }> {
  return headers.map((header, columnIndex) => {
    const maxLength = Math.max(
      String(toExcelCellValue(header) ?? '').length,
      ...rows.map((row) => String(toExcelCellValue(row[columnIndex]) ?? '').length)
    );

    return { width: Math.min(Math.max(maxLength + 2, 10), 50) };
  });
}

function getUniqueSheetName(title: string, usedNames: Set<string>): string {
  const baseName = (title || 'Data').substring(0, 31).replace(/[\\/?*[\]]/g, '_') || 'Data';
  let sheetName = baseName;
  let suffix = 2;

  while (usedNames.has(sheetName)) {
    const suffixText = ` (${suffix})`;
    sheetName = `${baseName.substring(0, 31 - suffixText.length)}${suffixText}`;
    suffix += 1;
  }

  usedNames.add(sheetName);
  return sheetName;
}

async function loadImageAsPngDataUrl(url: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Could not create image canvas'));
        return;
      }

      ctx.drawImage(img, 0, 0);
      resolve({
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
      });
    };
    img.onerror = () => reject(new Error(`Failed to load image from ${url}`));
    img.src = url;
  });
}

/**
 * Generate PDF report
 */
export async function generatePDF(reportData: ReportData, filename: string): Promise<void> {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let yPosition = 14;

  const reportPeriod = `${formatDate(reportData.dateRange.from)} - ${formatDate(reportData.dateRange.to)}`;
  const generatedAt = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  // Branded header strip
  const headerHeight = 28;
  setFillColor(doc, PDF_THEME.brandPrimary);
  doc.rect(0, 0, pageWidth, headerHeight, 'F');

  setTextColor(doc, PDF_THEME.white);
  let iconRendered = false;
  const iconX = 14;
  const iconY = 6;
  const iconSize = 12;
  try {
    const icon = await loadImageAsPngDataUrl('/svg/micro-finance-system-favicon.svg');
    doc.addImage(icon.dataUrl, 'PNG', iconX, iconY, iconSize, iconSize);
    iconRendered = true;
  } catch {
    // Fallback to text-only header when icon is unavailable.
  }

  const titleX = iconRendered ? iconX + iconSize + 4 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Micro-Finance System', titleX, 11);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Operational Report', titleX, 17);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Generated ${generatedAt}`, pageWidth - 14, 11, { align: 'right' });

  // Title + metadata block
  yPosition = headerHeight + 10;
  setTextColor(doc, PDF_THEME.textStrong);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(reportData.title, 14, yPosition);
  yPosition += 8;

  setFillColor(doc, PDF_THEME.rowAlt);
  setDrawColor(doc, PDF_THEME.border);
  doc.roundedRect(14, yPosition - 4, pageWidth - 28, 12, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  setTextColor(doc, PDF_THEME.textMuted);
  doc.text(`Reporting Period: ${reportPeriod}`, 18, yPosition + 3);
  yPosition += 16;

  // Summary section
  if (reportData.summary && Object.keys(reportData.summary).length > 0) {
    setTextColor(doc, PDF_THEME.textStrong);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Summary', 14, yPosition);
    yPosition += 8;

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const summaryEntries = Object.entries(reportData.summary);
    const summaryRows = summaryEntries.map(([key, value]) => [
      key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
      typeof value === 'number' && (key.includes('amount') || key.includes('total') || key.includes('principal') || key.includes('interest'))
        ? formatCurrency(value as number)
        : String(value),
    ]);

    autoTable(doc, {
      startY: yPosition,
      head: [['Metric', 'Value']],
      body: summaryRows,
      theme: 'grid',
      headStyles: {
        fillColor: PDF_THEME.brandPrimary as any,
        textColor: PDF_THEME.white as any,
        fontStyle: 'bold',
        fontSize: 9,
        halign: 'left',
      },
      bodyStyles: {
        textColor: PDF_THEME.textStrong as any,
        fontSize: 9,
      },
      alternateRowStyles: {
        fillColor: PDF_THEME.rowAlt as any,
      },
      styles: {
        lineColor: PDF_THEME.border as any,
        lineWidth: 0.1,
        cellPadding: 2.5,
      },
      margin: { left: 14, right: 14 },
    });

    yPosition = (doc as any).lastAutoTable.finalY + 10;
  }

  // Tables section
  if (reportData.tables && reportData.tables.length > 0) {
    reportData.tables.forEach((table, index) => {
      // Check if we need a new page
      if (yPosition > pageHeight - 60) {
        doc.addPage();
        yPosition = 20;
      }

      // Table title
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      setTextColor(doc, PDF_THEME.textStrong);
      doc.text(table.title, 14, yPosition);
      yPosition += 8;

      // Format rows - handle currency formatting
      const formattedRows = table.rows.map((row) =>
        row.map((cell, cellIndex) => {
          if (typeof cell === 'number') {
            // Check if this column header suggests it's a currency field
            if (cellIndex >= 0 && cellIndex < table.headers.length) {
              const header = table.headers[cellIndex].toLowerCase();
              if (
                header.includes('amount') ||
                header.includes('total') ||
                header.includes('principal') ||
                header.includes('interest') ||
                header.includes('payment') ||
                header.includes('outstanding') ||
                header.includes('fee') ||
                header.includes('penalty')
              ) {
                return formatCurrency(cell);
              }
            }
          }
          if (cell instanceof Date) {
            return formatDate(cell.toISOString());
          }
          if (cell === null || cell === undefined) {
            return 'N/A';
          }
          return String(cell);
        })
      );

      autoTable(doc, {
        startY: yPosition,
        head: [table.headers],
        body: formattedRows,
        theme: 'grid',
        headStyles: {
          fillColor: PDF_THEME.brandPrimaryDark as any,
          textColor: PDF_THEME.white as any,
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'left',
        },
        bodyStyles: {
          textColor: PDF_THEME.textStrong as any,
          fontSize: 8,
        },
        alternateRowStyles: {
          fillColor: PDF_THEME.rowAlt as any,
        },
        styles: {
          lineColor: PDF_THEME.border as any,
          lineWidth: 0.1,
          cellPadding: 2,
          overflow: 'linebreak',
        },
        margin: { left: 14, right: 14 },
        tableLineColor: PDF_THEME.border as any,
        tableLineWidth: 0.1,
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;

      // Add page break between tables (except last one)
      if (reportData.tables && index < reportData.tables.length - 1 && yPosition > pageHeight - 60) {
        doc.addPage();
        yPosition = 20;
      }
    });
  }

  // Footer on each page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    setDrawColor(doc, PDF_THEME.border);
    doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);
    doc.setFontSize(8);
    setTextColor(doc, PDF_THEME.textMuted);
    doc.setFont('helvetica', 'normal');
    doc.text('Micro-Finance System Reports', 14, pageHeight - 9);
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 9,
      { align: 'center' }
    );
    doc.text(`Period: ${reportPeriod}`, pageWidth - 14, pageHeight - 9, { align: 'right' });
    setTextColor(doc, PDF_THEME.textStrong);
  }

  // Save PDF
  doc.save(filename);
}

/**
 * Generate Excel report
 */
export async function generateExcel(reportData: ReportData, filename: string): Promise<void> {
  const sheets: Array<{ data: SheetData; sheet: string; columns: Array<{ width: number }> }> = [];
  const usedSheetNames = new Set<string>();

  // Summary sheet
  if (reportData.summary && Object.keys(reportData.summary).length > 0) {
    const summaryData = [
      ['Metric', 'Value'],
      ...Object.entries(reportData.summary).map(([key, value]) => [
        key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
        typeof value === 'number' ? value : String(value),
      ]),
    ];
    sheets.push({
      data: toExcelSheetData(summaryData[0], summaryData.slice(1)),
      sheet: getUniqueSheetName('Summary', usedSheetNames),
      columns: getExcelColumnWidths(summaryData[0], summaryData.slice(1)),
    });
  }

  // Data tables as separate sheets
  if (reportData.tables && reportData.tables.length > 0) {
    reportData.tables.forEach((table) => {
      sheets.push({
        data: toExcelSheetData(table.headers, table.rows),
        sheet: getUniqueSheetName(table.title, usedSheetNames),
        columns: getExcelColumnWidths(table.headers, table.rows),
      });
    });
  } else if (reportData.data && reportData.data.length > 0) {
    // If no tables but raw data, create a data sheet
    const headers = Object.keys(reportData.data[0]);
    const rows = reportData.data.map((row) => headers.map((h) => row[h]));
    sheets.push({
      data: toExcelSheetData(headers, rows),
      sheet: getUniqueSheetName('Data', usedSheetNames),
      columns: getExcelColumnWidths(headers, rows),
    });
  }

  if (sheets.length === 0) {
    sheets.push({
      data: [['No data available']],
      sheet: getUniqueSheetName('Data', usedSheetNames),
      columns: [{ width: 20 }],
    });
  }

  await writeExcelFile(sheets).toFile(filename);
}

/**
 * Generate CSV report
 */
export function generateCSV(reportData: ReportData, filename: string): void {
  // If we have tables, combine them into one CSV
  if (reportData.tables && reportData.tables.length > 0) {
    // For CSV, we'll create a single file with all tables separated by empty rows
    const csvRows: string[] = [];

    // Add summary if available
    if (reportData.summary && Object.keys(reportData.summary).length > 0) {
      csvRows.push('Summary');
      csvRows.push('Metric,Value');
      Object.entries(reportData.summary).forEach(([key, value]) => {
        const metric = key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
        csvRows.push(`"${metric}","${value}"`);
      });
      csvRows.push(''); // Empty row separator
    }

    // Add each table
    reportData.tables.forEach((table, index) => {
      if (index > 0) csvRows.push(''); // Empty row separator between tables
      csvRows.push(table.title);
      csvRows.push(table.headers.map((h) => `"${h}"`).join(','));
      table.rows.forEach((row) => {
        csvRows.push(row.map((cell) => {
          if (cell === null || cell === undefined) return '""';
          return `"${String(cell).replace(/"/g, '""')}"`;
        }).join(','));
      });
    });

    const csvContent = csvRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } else if (reportData.data && reportData.data.length > 0) {
    // Use existing CSV export utility
    exportToCSV(reportData.data, filename);
  } else {
    console.warn('No data to export to CSV');
  }
}

/**
 * Generate report in specified format
 */
export function generateReport(
  reportData: ReportData,
  format: 'pdf' | 'csv' | 'excel',
  filename?: string
): Promise<void> {
  const defaultFilename = `${reportData.title.replace(/\s+/g, '-')}-${reportData.dateRange.from}-to-${reportData.dateRange.to}.${format === 'excel' ? 'xlsx' : format}`;
  const finalFilename = filename || defaultFilename;

  switch (format) {
    case 'pdf':
      return generatePDF(reportData, finalFilename);
    case 'excel':
      return generateExcel(reportData, finalFilename);
    case 'csv':
      generateCSV(reportData, finalFilename);
      return Promise.resolve();
    default:
      throw new Error(`Unsupported format: ${format}`);
  }
}
