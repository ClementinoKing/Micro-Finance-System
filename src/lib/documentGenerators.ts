import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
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

/**
 * Format currency value
 */
function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'MWK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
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

/**
 * Generate PDF report
 */
export function generatePDF(reportData: ReportData, filename: string): void {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let yPosition = 20;

  // Header
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(reportData.title, pageWidth / 2, yPosition, { align: 'center' });
  yPosition += 10;

  // Date range
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const dateRangeText = `Period: ${formatDate(reportData.dateRange.from)} - ${formatDate(reportData.dateRange.to)}`;
  doc.text(dateRangeText, pageWidth / 2, yPosition, { align: 'center' });
  yPosition += 15;

  // Generated date
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text(
    `Generated: ${new Date().toLocaleString()}`,
    pageWidth / 2,
    yPosition,
    { align: 'center' }
  );
  doc.setTextColor(0, 0, 0);
  yPosition += 10;

  // Summary section
  if (reportData.summary && Object.keys(reportData.summary).length > 0) {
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
      theme: 'striped',
      headStyles: { fillColor: [66, 139, 202] },
      styles: { fontSize: 9 },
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
      doc.text(table.title, 14, yPosition);
      yPosition += 8;

      // Format rows - handle currency formatting
      const formattedRows = table.rows.map((row) =>
        row.map((cell) => {
          if (typeof cell === 'number') {
            // Check if this column header suggests it's a currency field
            const headerIndex = row.indexOf(cell);
            if (headerIndex >= 0 && headerIndex < table.headers.length) {
              const header = table.headers[headerIndex].toLowerCase();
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
        theme: 'striped',
        headStyles: { fillColor: [66, 139, 202] },
        styles: { fontSize: 8 },
        margin: { left: 14, right: 14 },
        columnStyles: {
          // Auto-adjust column widths
        },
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
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 10,
      { align: 'center' }
    );
    doc.setTextColor(0, 0, 0);
  }

  // Save PDF
  doc.save(filename);
}

/**
 * Generate Excel report
 */
export function generateExcel(reportData: ReportData, filename: string): void {
  const workbook = XLSX.utils.book_new();

  // Summary sheet
  if (reportData.summary && Object.keys(reportData.summary).length > 0) {
    const summaryData = [
      ['Metric', 'Value'],
      ...Object.entries(reportData.summary).map(([key, value]) => [
        key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
        typeof value === 'number' ? value : String(value),
      ]),
    ];
    const summarySheet = XLSX.utils.aoa_to_sheet(summaryData);
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');
  }

  // Data tables as separate sheets
  if (reportData.tables && reportData.tables.length > 0) {
    reportData.tables.forEach((table) => {
      const sheetData = [table.headers, ...table.rows];
      const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
      
      // Auto-size columns
      const colWidths = table.headers.map((_, colIndex) => {
        const maxLength = Math.max(
          table.headers[colIndex].length,
          ...table.rows.map((row) => {
            const cell = row[colIndex];
            return cell ? String(cell).length : 0;
          })
        );
        return { wch: Math.min(Math.max(maxLength + 2, 10), 50) };
      });
      worksheet['!cols'] = colWidths;

      // Use sanitized sheet name (Excel has restrictions)
      const sheetName = table.title.substring(0, 31).replace(/[\\/?*\[\]]/g, '_');
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    });
  } else if (reportData.data && reportData.data.length > 0) {
    // If no tables but raw data, create a data sheet
    const headers = Object.keys(reportData.data[0]);
    const rows = reportData.data.map((row) => headers.map((h) => row[h]));
    const sheetData = [headers, ...rows];
    const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Data');
  }

  // Save Excel file
  XLSX.writeFile(workbook, filename);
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
): void {
  const defaultFilename = `${reportData.title.replace(/\s+/g, '-')}-${reportData.dateRange.from}-to-${reportData.dateRange.to}.${format === 'excel' ? 'xlsx' : format}`;
  const finalFilename = filename || defaultFilename;

  switch (format) {
    case 'pdf':
      generatePDF(reportData, finalFilename);
      break;
    case 'excel':
      generateExcel(reportData, finalFilename);
      break;
    case 'csv':
      generateCSV(reportData, finalFilename);
      break;
    default:
      throw new Error(`Unsupported format: ${format}`);
  }
}
