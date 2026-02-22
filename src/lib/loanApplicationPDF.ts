import { jsPDF } from 'jspdf';
import type { LoanApplicationWithRelations, GroupMember } from './loanApplications';

export interface GeneratedPdfOutput {
  blob: Blob;
  fileName: string;
}

interface GeneratePdfOptions {
  autoDownload?: boolean;
}

/* ------------------------- Color Constants ------------------------- */
const COLORS = {
  primary: { r: 0, g: 51, b: 102 }, // Dark blue - #003366
  secondary: { r: 66, g: 139, b: 202 }, // Medium blue - #428BCA
  light: { r: 240, g: 248, b: 255 }, // Light blue - #F0F8FF
  mediumLight: { r: 230, g: 240, b: 250 }, // Medium light blue - #E6F0FA
  border: { r: 200, g: 220, b: 240 }, // Light blue border - #C8DCF0
  text: { r: 0, g: 0, b: 0 }, // Black
  textMuted: { r: 100, g: 100, b: 100 }, // Gray
  white: { r: 255, g: 255, b: 255 }, // White
};

/* ------------------------- Alignment Constants ------------------------- */
const ALIGNMENT = {
  labelWidth: 50, // Standard width for labels before input fields
  fieldSpacing: 5, // Vertical spacing between fields
  lineSpacing: 6, // Spacing for multi-line text
  sectionSpacing: 8, // Spacing after section headers
  valueOffset: 4, // Vertical offset for values above lines (lineY - valueOffset)
  labelLineGap: 3, // Gap between label and line
  linePadding: 2, // Horizontal padding for values on lines
};

const TYPE_SCALE = {
  title: 15.5,
  subtitle: 11.5,
  section: 10.5,
  body: 9.5,
  small: 8.5,
};

/* ------------------------- Utilities ------------------------- */

function formatDate(date?: string | null) {
  if (!date) return '';
  const d = new Date(date);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatDateTime(date?: string | null) {
  const value = date ? new Date(date) : new Date();
  return value.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCurrency(val?: number | null) {
  if (val === null || val === undefined) return '';
  return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function calculateAge(dateOfBirth?: string | null): string {
  if (!dateOfBirth) return '';
  const birth = new Date(dateOfBirth);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age.toString();
}

function finalizePdfOutput(
  doc: jsPDF,
  fileName: string,
  options?: GeneratePdfOptions
): GeneratedPdfOutput {
  if (options?.autoDownload !== false) {
    doc.save(fileName);
  }
  const blob = doc.output('blob');
  return { blob, fileName };
}

/**
 * Load image as base64 data URL
 */
function loadImageAsDataURL(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    fetch(url)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to fetch image: ${response.statusText}`);
        }
        return response.blob();
      })
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Failed to convert image to data URL'));
          }
        };
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(blob);
      })
      .catch(() => {
        // Fallback to Image approach if fetch fails
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
          } else {
            reject(new Error('Could not get canvas context'));
          }
        };
        img.onerror = () => reject(new Error(`Failed to load image from ${url}`));
        img.src = url;
      });
  });
}

/**
 * Add logo and contact information to PDF
 * Returns the new yPosition after adding logo and contact info
 */
async function addLogoAndContactInfo(
  doc: jsPDF,
  yPosition: number,
  pageWidth: number,
  margin: number
): Promise<number> {
  const logoPath = '/img/Platinum Finance LTD Logo.png';
  let logoHeight = 0;

  try {
    const logoDataUrl = await loadImageAsDataURL(logoPath);
    // Logo is typically more square than letterhead, use a reasonable max width
    const logoMaxWidth = Math.min(pageWidth - 2 * margin, 50); // Max 50mm width for logo
    const logoAspectRatio = 1.5; // Adjust based on actual logo dimensions
    const logoWidth = logoMaxWidth;
    logoHeight = logoWidth / logoAspectRatio;
    
    // Center the logo
    const logoX = (pageWidth - logoWidth) / 2;
    doc.addImage(logoDataUrl, 'PNG', logoX, yPosition, logoWidth, logoHeight);
    yPosition += logoHeight + 6;
  } catch {
    // Failed to load logo, skip but continue
  }

  // Add contact information below logo
  doc.setFontSize(11);
  doc.setFont('times', 'normal');
  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  
  const contactInfo = [
    'P. Box 3383, Lilongwe Malawi',
    'Cell: +265 (0) 996 132 252. Email: info@platinumfinancelimited.com'
  ];
  
  contactInfo.forEach((line) => {
    doc.text(line, pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 6;
  });

  // Divider line for a cleaner professional separation from body content.
  doc.setDrawColor(COLORS.border.r, COLORS.border.g, COLORS.border.b);
  doc.setLineWidth(0.35);
  doc.line(margin, yPosition + 1, pageWidth - margin, yPosition + 1);

  return yPosition + 7; // Add spacing after divider
}

function addProfessionalPageDecorations(
  doc: jsPDF,
  pageWidth: number,
  pageHeight: number,
  margin: number,
  documentTitle: string,
  applicationNumber: string | null | undefined
) {
  const totalPages = doc.getNumberOfPages();
  const generatedAt = formatDateTime();
  const safeApplicationNumber = applicationNumber || 'N/A';

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Footer divider
    doc.setDrawColor(COLORS.border.r, COLORS.border.g, COLORS.border.b);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);

    // Footer metadata
    doc.setFontSize(7.5);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text(`Generated: ${generatedAt}`, margin, pageHeight - 8);
    doc.text(`${documentTitle} | Ref: ${safeApplicationNumber}`, pageWidth / 2, pageHeight - 8, { align: 'center' });
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 8, { align: 'right' });

    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  }
}

function applyDocumentTypography(doc: jsPDF): void {
  doc.setLineHeightFactor(1.35);
  doc.setFont('times', 'normal');
  doc.setFontSize(TYPE_SCALE.body);
  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
}

function drawDocumentTitleBlock(
  doc: jsPDF,
  title: string,
  pageWidth: number,
  margin: number,
  y: number,
  subtitle?: string
): number {
  const barHeight = 10;
  doc.setFillColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  doc.rect(margin, y - 5, pageWidth - 2 * margin, barHeight, 'F');

  doc.setFontSize(TYPE_SCALE.title);
  doc.setFont('times', 'bold');
  doc.setTextColor(COLORS.white.r, COLORS.white.g, COLORS.white.b);
  doc.text(title, pageWidth / 2, y + 1.8, { align: 'center' });

  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  let nextY = y + 10;

  if (subtitle) {
    doc.setFontSize(TYPE_SCALE.small);
    doc.setFont('times', 'italic');
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text(subtitle, pageWidth / 2, nextY - 1, { align: 'center' });
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    nextY += 3;
  }

  return nextY;
}

function drawBodyParagraph(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  leading: number = 4.8
): number {
  const lines = doc.splitTextToSize(text, maxWidth);
  doc.text(lines, x, y);
  return y + lines.length * leading;
}

function drawSignatureLine(
  doc: jsPDF,
  label: string,
  x: number,
  y: number,
  width: number,
  value?: string
): number {
  doc.setFontSize(TYPE_SCALE.body);
  doc.setFont('times', 'bold');
  doc.text(label, x, y);
  const labelWidth = doc.getTextWidth(label);
  const lineX = x + labelWidth + 2;
  doc.setLineWidth(0.4);
  doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  doc.line(lineX, y + 1, x + width, y + 1);
  if (value) {
    doc.setFont('times', 'normal');
    doc.text(value, lineX + 2, y - 2);
  }
  return y + 7.5;
}

/**
 * Draw a form field with proper alignment
 */
function drawFormField(
  doc: jsPDF,
  label: string,
  value: string | null | undefined,
  x: number,
  y: number,
  labelWidth: number,
  lineWidth: number,
  fontSize: number = 9
): number {
  doc.setFontSize(fontSize);
  doc.setFont('times', 'normal');
  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  
  // Draw label
  doc.text(label, x, y);
  
  // Calculate line position
  const lineX = x + labelWidth;
  const lineY = y + ALIGNMENT.labelLineGap + 1;
  
  // Draw line
  doc.setLineWidth(0.4);
  doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  doc.line(lineX, lineY, lineX + lineWidth, lineY);
  
  // Add value above the line if provided
  if (value && value !== 'N/A' && value !== '') {
    doc.setFont('times', 'bold');
    doc.text(value, lineX + ALIGNMENT.linePadding, lineY - ALIGNMENT.valueOffset);
  }
  
  return y + ALIGNMENT.fieldSpacing + 3;
}

/**
 * Draw a section header with blue background
 */
function drawSectionHeader(
  doc: jsPDF,
  title: string,
  x: number,
  y: number,
  width: number
): number {
  // Blue background
  doc.setFillColor(COLORS.mediumLight.r, COLORS.mediumLight.g, COLORS.mediumLight.b);
  doc.rect(x, y - 4, width, 8, 'F');
  
  // Title text
  doc.setFontSize(TYPE_SCALE.section);
  doc.setFont('times', 'bold');
  doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  doc.text(title, x + 2, y);
  
  // Reset text color
  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  
  return y + ALIGNMENT.sectionSpacing + 1;
}

/**
 * Draw multiple blank lines with proper alignment
 */
function drawBlankLines(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  count: number
): number {
  doc.setLineWidth(0.4);
  doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  for (let i = 0; i < count; i++) {
    doc.line(x, y + 1, x + width, y + 1);
    y += 5;
  }
  return y;
}

/**
 * Draw a two-column field layout
 */
function drawTwoColumnField(
  doc: jsPDF,
  label1: string,
  value1: string | null | undefined,
  label2: string,
  value2: string | null | undefined,
  x: number,
  y: number,
  labelWidth: number,
  lineWidth1: number,
  lineWidth2: number,
  gap: number = 10
): number {
  doc.setFontSize(9);
  doc.setFont('times', 'normal');
  doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
  
  // First column
  doc.text(label1, x, y);
  const lineX1 = x + labelWidth;
  const lineY = y + ALIGNMENT.labelLineGap + 1;
  doc.setLineWidth(0.4);
  doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
  doc.line(lineX1, lineY, lineX1 + lineWidth1, lineY);
  if (value1 && value1 !== 'N/A' && value1 !== '') {
    doc.setFont('times', 'bold');
    doc.text(value1, lineX1 + ALIGNMENT.linePadding, lineY - ALIGNMENT.valueOffset);
  }
  
  // Second column
  const col2X = lineX1 + lineWidth1 + gap;
  doc.setFontSize(9);
  doc.setFont('times', 'normal');
  doc.text(label2, col2X, y);
  const lineX2 = col2X + labelWidth;
  doc.line(lineX2, lineY, lineX2 + lineWidth2, lineY);
  if (value2 && value2 !== 'N/A' && value2 !== '') {
    doc.setFont('times', 'bold');
    doc.text(value2, lineX2 + ALIGNMENT.linePadding, lineY - ALIGNMENT.valueOffset);
  }
  
  return y + ALIGNMENT.fieldSpacing + 3;
}

/* ------------------------- Generator ------------------------- */

/**
 * Generate Group Loan Application Form PDF with all group members
 */
export async function generateGroupLoanApplicationFormPDF(
  application: LoanApplicationWithRelations,
  groupMembers: GroupMember[],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'GROUP LOAN APPLICATION FORM',
      pageWidth,
      margin,
      yPosition
    );

    // Application Number
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 3, pageWidth - 2 * margin, 8, 2, 2, 'F');
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    const appNumLabelWidth = doc.getTextWidth('Application Number');
    const appNumLabelY = yPosition + 3;
    doc.text('Application Number', margin + 3, appNumLabelY);
    const appNumLineX = margin + 3 + appNumLabelWidth + 5;
    const appNumLineY = appNumLabelY; // Align line with label baseline
    doc.setLineWidth(0.5);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(appNumLineX, appNumLineY, appNumLineX + 100, appNumLineY);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    if (application.application_number) {
      doc.setFont('times', 'bold');
      // Position value perfectly aligned on the line, matching the label baseline
      doc.text(application.application_number, appNumLineX + ALIGNMENT.linePadding, appNumLineY - 1);
    }
    yPosition += 12;

    // Group Loan Details Section
    yPosition = drawSectionHeader(doc, 'GROUP LOAN DETAILS', margin, yPosition, pageWidth - 2 * margin);

    // Total Amount
    yPosition = drawFormField(
      doc,
      'Total Loan Amount:',
      application.amount ? formatCurrency(application.amount) : null,
      margin,
      yPosition,
      40,
      pageWidth - margin - margin - 40,
      9
    );

    // Repayment Period
    yPosition = drawFormField(
      doc,
      'Repayment Period (months):',
      application.term ? application.term.toString() : null,
      margin,
      yPosition,
      50,
      pageWidth - margin - margin - 50,
      9
    );

    // Monthly Instalment
    yPosition = drawFormField(
      doc,
      'Monthly Instalment (Calculated):',
      application.monthly_payment ? formatCurrency(application.monthly_payment) : null,
      margin,
      yPosition,
      65,
      pageWidth - margin - margin - 65,
      9
    );

    yPosition += 5;

    // Group Members Section
    yPosition = drawSectionHeader(doc, 'GROUP MEMBERS', margin, yPosition, pageWidth - 2 * margin);

    // Table header
    doc.setFontSize(9);
    doc.setFont('times', 'bold');
    doc.setFillColor(COLORS.mediumLight.r, COLORS.mediumLight.g, COLORS.mediumLight.b);
    const tableHeaderY = yPosition;
    doc.rect(margin, tableHeaderY - 4, pageWidth - 2 * margin, 7, 'F');
    doc.text('No.', margin + 2, tableHeaderY);
    doc.text('Name', margin + 15, tableHeaderY);
    doc.text('National ID', margin + 80, tableHeaderY);
    doc.text('Amount (MK)', margin + 130, tableHeaderY);
    yPosition += 8;

    // Group members list
    doc.setFont('times', 'normal');
    let totalGroupAmount = 0;
    groupMembers.forEach((member, index) => {
      if (yPosition > pageHeight - 30) {
        doc.addPage();
        yPosition = margin;
      }

      const rowY = yPosition;
      doc.text((index + 1).toString(), margin + 2, rowY);
      doc.text(member.name, margin + 15, rowY);
      doc.text(member.national_id || 'N/A', margin + 80, rowY);
      doc.setFont('times', 'bold');
      doc.text(formatCurrency(member.amount), margin + 130, rowY);
      doc.setFont('times', 'normal');
      totalGroupAmount += member.amount;
      yPosition += 5;
    });

    // Total row
    yPosition += 2;
    doc.setFont('times', 'bold');
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.rect(margin, yPosition - 3, pageWidth - 2 * margin, 6, 'F');
    doc.text('Total:', margin + 120, yPosition);
    doc.text(formatCurrency(totalGroupAmount), margin + 130, yPosition);
    yPosition += 8;

    // Main Applicant Details Section
    yPosition = drawSectionHeader(doc, 'MAIN APPLICANT DETAILS', margin, yPosition, pageWidth - 2 * margin);

    // Name
    yPosition = drawFormField(
      doc,
      'Full Name:',
      `${client.first_name || ''} ${client.last_name || ''}`.trim() || null,
      margin,
      yPosition,
      25,
      pageWidth - margin - margin - 25,
      9
    );

    // Email
    yPosition = drawFormField(
      doc,
      'Email:',
      client.email || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    // Phone
    yPosition = drawFormField(
      doc,
      'Phone:',
      client.main_phone || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    // Address
    yPosition = drawFormField(
      doc,
      'Address:',
      client.address || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    // Purpose
    yPosition = drawFormField(
      doc,
      'Purpose:',
      application.product?.name || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Group Loan Application Form',
      application.application_number
    );

    const fileName = `GROUP-LOAN-APPLICATION-FORM-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw new Error('Failed to generate PDF. Please try again.');
  }
}

export async function generateLoanApplicationFormPDF(
  application: LoanApplicationWithRelations,
  groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  // Check if this is a group loan
  const isGroupLoan = groupMembers.length > 0 || 
    (application.product?.name && application.product.name.toLowerCase().includes('group'));
  
  if (isGroupLoan && groupMembers.length > 0) {
    return generateGroupLoanApplicationFormPDF(application, groupMembers, options);
  }
  
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'LOAN APPLICATION FORM',
      pageWidth,
      margin,
      yPosition
    );

    // Application Number with light blue background
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 3, pageWidth - 2 * margin, 8, 2, 2, 'F');
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    const appNumLabelWidth = doc.getTextWidth('Application Number');
    const appNumLabelY = yPosition + 3;
    doc.text('Application Number', margin + 3, appNumLabelY);
    const appNumLineX = margin + 3 + appNumLabelWidth + 5;
    const appNumLineY = appNumLabelY; // Align line with label baseline
    doc.setLineWidth(0.5);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(appNumLineX, appNumLineY, appNumLineX + 100, appNumLineY);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    if (application.application_number) {
      doc.setFont('times', 'bold');
      // Position value perfectly aligned on the line, matching the label baseline
      doc.text(application.application_number, appNumLineX + ALIGNMENT.linePadding, appNumLineY - 1);
    }
    yPosition += 12;

    // Check if we need a new page
    if (yPosition > pageHeight - 120) {
      doc.addPage();
      yPosition = margin;
    }

    // SECTION 1: PERSONAL DETAILS
    yPosition = drawSectionHeader(doc, '1. PERSONAL DETAILS', margin, yPosition, pageWidth - 2 * margin);

    // Title and Surname - two columns with proper alignment
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const titleLabelY = yPosition;
    doc.text('Title', margin, titleLabelY);
    doc.text('Surname', margin + 50, titleLabelY);
    yPosition += ALIGNMENT.labelLineGap;
    const titleLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const titleLineX1 = margin + 12;
    const titleLineX2 = margin + 62;
    doc.line(titleLineX1, titleLineY, margin + 40, titleLineY);
    doc.line(titleLineX2, titleLineY, margin + 150, titleLineY);
    if (client.last_name) {
      doc.setFont('times', 'bold');
      doc.text(client.last_name, titleLineX2 + ALIGNMENT.linePadding, titleLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // First Name(s) - full width with proper alignment
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('First Name(s)', margin, yPosition);
    yPosition += ALIGNMENT.labelLineGap;
    const firstNameLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const firstNameLineX = margin + doc.getTextWidth('First Name(s)') + ALIGNMENT.labelLineGap;
    doc.line(firstNameLineX, firstNameLineY, pageWidth - margin, firstNameLineY);
    if (client.first_name) {
      doc.setFont('times', 'bold');
      doc.text(client.first_name, firstNameLineX + ALIGNMENT.linePadding, firstNameLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // ID Type options
    doc.setFontSize(8);
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text('ID Type: Passport   Driving Licence   Other (specify)', margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 6;

    // ID Number and Age - two columns
    yPosition = drawTwoColumnField(
      doc,
      'ID Number:',
      client.id_number || null,
      'Age:',
      calculateAge(client.date_of_birth) !== 'N/A' ? calculateAge(client.date_of_birth) : null,
      margin,
      yPosition,
      25,
      75,
      30,
      5
    );

    // Marital Status options
    doc.setFontSize(8);
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text('Marital Status: Married   Single   Widowed   Divorced', margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 6;

    // Number of Dependants
    yPosition = drawFormField(
      doc,
      'Number of Dependants:',
      client.dependents !== null && client.dependents !== undefined ? client.dependents.toString() : null,
      margin,
      yPosition,
      45,
      55,
      9
    );

    // Home Telephone Number/cell
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Home Telephone Number/cell:', margin, yPosition);
    yPosition += ALIGNMENT.labelLineGap;
    const homePhoneLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const homePhoneLineX = margin + doc.getTextWidth('Home Telephone Number/cell:') + ALIGNMENT.labelLineGap;
    doc.line(homePhoneLineX, homePhoneLineY, pageWidth - margin, homePhoneLineY);
    if (client.main_phone) {
      const phoneText = doc.splitTextToSize(client.main_phone, pageWidth - margin - homePhoneLineX);
      doc.setFont('times', 'bold');
      doc.text(phoneText, homePhoneLineX + ALIGNMENT.linePadding, homePhoneLineY - ALIGNMENT.valueOffset);
      yPosition += phoneText.length * 4;
    }
    yPosition += 3;

    // Nationality
    yPosition = drawFormField(
      doc,
      'Nationality:',
      client.nationality || null,
      margin,
      yPosition,
      25,
      pageWidth - margin - margin - 25,
      9
    );

    yPosition += 3;

    // SECTION 2: EMPLOYMENT / COMPANY DETAILS
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }

    yPosition = drawSectionHeader(doc, '2. EMPLOYMENT / COMPANY DETAILS', margin, yPosition, pageWidth - 2 * margin);

    // Name of employer - label on left, value on line at the side
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const employerLabelY = yPosition;
    doc.text('Name of employer (if self-employed name of business):', margin, employerLabelY);
    yPosition += ALIGNMENT.labelLineGap;
    const companyLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const employerLabelWidth = doc.getTextWidth('Name of employer (if self-employed name of business):');
    const companyLineX = margin + employerLabelWidth + ALIGNMENT.labelLineGap;
    doc.line(companyLineX, companyLineY, pageWidth - margin, companyLineY);
    if (client.employment_company) {
      doc.setFont('times', 'bold');
      doc.text(client.employment_company, companyLineX + ALIGNMENT.linePadding, companyLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // Address - single line
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Address:', margin, yPosition);
    yPosition += ALIGNMENT.labelLineGap;
    const addressLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const addressLineX = margin + doc.getTextWidth('Address:') + ALIGNMENT.labelLineGap;
    doc.line(addressLineX, addressLineY, pageWidth - margin, addressLineY);
    if (client.address) {
      doc.setFont('times', 'bold');
      doc.text(client.address, addressLineX + ALIGNMENT.linePadding, addressLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // Telephone Numbers - Home and Mobile (two columns)
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Telephone Numbers(s):', margin, yPosition);
    yPosition += ALIGNMENT.labelLineGap;
    const telLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    // Home phone field
    const homeLabelX = margin + 45;
    const homeLineX = homeLabelX + doc.getTextWidth('Home:') + ALIGNMENT.labelLineGap;
    doc.text('Home:', homeLabelX, yPosition);
    doc.line(homeLineX, telLineY, homeLineX + 40, telLineY);
    // Mobile phone field
    const mobileLabelX = homeLineX + 40 + 10;
    const mobileLineX = mobileLabelX + doc.getTextWidth('Mobile:') + ALIGNMENT.labelLineGap;
    doc.text('Mobile:', mobileLabelX, yPosition);
    doc.line(mobileLineX, telLineY, pageWidth - margin, telLineY);
    // Values
    if (client.home_phone) {
      doc.setFont('times', 'bold');
      doc.text(client.home_phone, homeLineX + ALIGNMENT.linePadding, telLineY - ALIGNMENT.valueOffset);
    }
    if (client.main_phone) {
      doc.setFont('times', 'bold');
      doc.text(client.main_phone, mobileLineX + ALIGNMENT.linePadding, telLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // E-Mail
    yPosition = drawFormField(
      doc,
      'E-Mail:',
      client.email || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    // Present Position
    yPosition = drawFormField(
      doc,
      'Present Position:',
      client.employment_position || null,
      margin,
      yPosition,
      35,
      pageWidth - margin - margin - 35,
      9
    );

    // Years with Employer/In Occupation
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Years with Employer/In Occupation:', margin, yPosition);
    yPosition += 4;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 70, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 7;

    doc.setFontSize(8);
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text('(If one year or less, details of previous employment)', margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 5;

    // EMPLOYER section
    doc.setFontSize(9);
    doc.text('EMPLOYER', margin, yPosition);
    yPosition += 5;
    yPosition = drawBlankLines(doc, margin, yPosition, pageWidth - margin * 2, 4);
    yPosition += 5;

    // SECTION 3: RESIDENTIAL DETAILS
    if (yPosition > pageHeight - 60) {
      doc.addPage();
      yPosition = margin;
    }

    yPosition = drawSectionHeader(doc, '3. RESIDENTIAL DETAILS', margin, yPosition, pageWidth - 2 * margin);

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Residence Physical Address:', margin, yPosition);
    yPosition += ALIGNMENT.labelLineGap + 1;
    const residenceLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const residenceLineX = margin + doc.getTextWidth('Residence Physical Address:') + ALIGNMENT.labelLineGap;
    doc.line(residenceLineX, residenceLineY, pageWidth - margin, residenceLineY);
    if (client.address) {
      doc.setFont('times', 'bold');
      doc.text(client.address, residenceLineX + ALIGNMENT.linePadding, residenceLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // SECTION 4: FACILITY REQUIRED
    if (yPosition > pageHeight - 80) {
      doc.addPage();
      yPosition = margin;
    }

    yPosition = drawSectionHeader(doc, '4. FACILITY REQUIRED', margin, yPosition, pageWidth - 2 * margin);

    // Amount and Repayment Period - two columns
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const amountLabelY = yPosition;
    doc.text('Amount:', margin, amountLabelY);
    doc.text('Repayment Period (months):', margin + 80, amountLabelY);
    yPosition += ALIGNMENT.labelLineGap;
    const facilityLineY = yPosition + 1;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const amountLineX = margin + doc.getTextWidth('Amount:') + ALIGNMENT.labelLineGap;
    doc.line(amountLineX, facilityLineY, amountLineX + 50, facilityLineY);
    const periodLineX = margin + 80 + doc.getTextWidth('Repayment Period (months):') + ALIGNMENT.labelLineGap;
    doc.line(periodLineX, facilityLineY, pageWidth - margin, facilityLineY);
    if (application.amount) {
      doc.setFont('times', 'bold');
      doc.text(formatCurrency(application.amount), amountLineX + ALIGNMENT.linePadding, facilityLineY - ALIGNMENT.valueOffset);
    }
    if (application.term) {
      doc.setFont('times', 'bold');
      doc.text(application.term.toString(), periodLineX + ALIGNMENT.linePadding, facilityLineY - ALIGNMENT.valueOffset);
    }
    yPosition += 7;

    // Monthly Instalment
    yPosition = drawFormField(
      doc,
      'Monthly Instalment (Calculated):',
      application.monthly_payment ? formatCurrency(application.monthly_payment) : null,
      margin,
      yPosition,
      65,
      pageWidth - margin - margin - 65,
      9
    );

    // Start Date and End Date - two columns
    yPosition = drawTwoColumnField(
      doc,
      'Start DATE:',
      application.approved_at ? formatDate(application.approved_at) : null,
      'End Date:',
      null,
      margin,
      yPosition,
      25,
      50,
      50,
      5
    );

    // Purpose
    yPosition = drawFormField(
      doc,
      'Purpose:',
      application.product?.name || null,
      margin,
      yPosition,
      20,
      pageWidth - margin - margin - 20,
      9
    );

    // Security Details
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Security Details:', margin, yPosition);
    yPosition += 5;
    yPosition = drawBlankLines(doc, margin, yPosition, pageWidth - margin * 2, 2);
    if (application.collateral_type || application.collateral_value) {
      yPosition -= 10;
      const securityText = `${application.collateral_type || ''} - ${formatCurrency(application.collateral_value)}`;
      const securityLines = doc.splitTextToSize(securityText, pageWidth - margin * 2);
      doc.text(securityLines, margin + 2, yPosition - 2);
      yPosition += securityLines.length * 4 + 5;
    }
    yPosition += 5;

    // SECTION 5: INCOME DETAILS
    if (yPosition > pageHeight - 120) {
      doc.addPage();
      yPosition = margin;
    }

    yPosition = drawSectionHeader(doc, '5. INCOME DETAILS', margin, yPosition, pageWidth - 2 * margin);

    // Gross Monthly Income
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Gross Monthly Income: K', margin, yPosition);
    yPosition += 4;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    const grossIncomeLineY = yPosition + 1;
    doc.line(margin + 50, grossIncomeLineY, pageWidth - margin, grossIncomeLineY);
    yPosition += 5;

    doc.setFontSize(8);
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    doc.text('(Provide supporting evidence)', margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 6;

    const grossMonthlyIncome =
      application.client?.gross_monthly_income !== null && application.client?.gross_monthly_income !== undefined
        ? Number(application.client.gross_monthly_income)
        : null;
    const otherIncome =
      application.client?.other_income !== null && application.client?.other_income !== undefined
        ? Number(application.client.other_income)
        : null;
    const totalGrossIncome =
      application.client?.total_gross_income !== null && application.client?.total_gross_income !== undefined
        ? Number(application.client.total_gross_income)
        : grossMonthlyIncome !== null || otherIncome !== null
          ? Number(grossMonthlyIncome || 0) + Number(otherIncome || 0)
          : null;
    const netTakeHomePay =
      application.client?.net_take_home_pay !== null && application.client?.net_take_home_pay !== undefined
        ? Number(application.client.net_take_home_pay)
        : null;

    if (grossMonthlyIncome !== null) {
      doc.setFont('times', 'bold');
      doc.text(formatCurrency(grossMonthlyIncome), margin + 52, grossIncomeLineY - ALIGNMENT.valueOffset);
      doc.setFont('times', 'normal');
    }

    // Other Income
    yPosition = drawFormField(
      doc,
      'Other Income: K',
      otherIncome !== null ? formatCurrency(otherIncome) : null,
      margin,
      yPosition,
      35,
      pageWidth - margin - margin - 35,
      9
    );

    // Total Gross Income
    yPosition = drawFormField(
      doc,
      'Total Gross Income: K',
      totalGrossIncome !== null ? formatCurrency(totalGrossIncome) : null,
      margin,
      yPosition,
      45,
      pageWidth - margin - margin - 45,
      9
    );

    // Net Take Home Pay
    yPosition = drawFormField(
      doc,
      'Net Take Home Pay: K',
      netTakeHomePay !== null ? formatCurrency(netTakeHomePay) : null,
      margin,
      yPosition,
      45,
      pageWidth - margin - margin - 45,
      9
    );

    doc.setFontSize(8);
    doc.setTextColor(COLORS.textMuted.r, COLORS.textMuted.g, COLORS.textMuted.b);
    const evidenceText =
      '(For Individuals-Attach bank statements for past 6 months or latest 3 payslips. Institutions – Attach financial analysis for the past 3 years, bank statements for past 6 months)';
    const evidenceLines = doc.splitTextToSize(evidenceText, pageWidth - margin * 2);
    doc.text(evidenceLines, margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += evidenceLines.length * 4 + 5;

    doc.setFontSize(9);
    doc.text(
      'Will employer provide us with an irrevocable undertaking to remit salary and all your emoluments to your account? YES   NO',
      margin,
      yPosition
    );
    yPosition += 8;

    doc.text('Please provide details of other financial obligations', margin, yPosition);
    yPosition += 6;

    // Financial obligations table header
    doc.setFontSize(8);
    doc.setFont('times', 'bold');
    const tableHeaderY = yPosition;
    doc.text('Details of commitment', margin, tableHeaderY);
    doc.text('When to', margin + 50, tableHeaderY);
    doc.text('Monthly', margin + 80, tableHeaderY);
    doc.text('Finish', margin + 110, tableHeaderY);
    yPosition += 5;

    // Financial obligations rows
    doc.setFont('times', 'normal');
    const obligations = ['Car loan', 'House loan', 'Insurance Premiums', 'Other (specify)'];
    const obligationLineY = yPosition + 1;
    for (const item of obligations) {
      doc.text(item, margin, yPosition);
      doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
      // Align lines with header columns
      doc.line(margin + 35, obligationLineY, margin + 75, obligationLineY);
      doc.line(margin + 78, obligationLineY, margin + 105, obligationLineY);
      doc.line(margin + 108, obligationLineY, margin + 140, obligationLineY);
      yPosition += 6;
    }
    yPosition += 10;

    // DECLARATION PAGE
    doc.addPage();
    yPosition = margin;

    // Blue header bar
    doc.setFillColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.rect(margin, yPosition - 5, pageWidth - 2 * margin, 10, 'F');
    doc.setFontSize(12);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.white.r, COLORS.white.g, COLORS.white.b);
    doc.text('DECLARATION BY THE APPLICANT', pageWidth / 2, yPosition + 2, { align: 'center' });
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 10;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('I/We, The undersigned', margin, yPosition);
    yPosition += 4;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 45, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;

    doc.setFont('times', 'bold');
    doc.text('DECLARE AS FOLLOWS:', margin, yPosition);
    yPosition += 7;

    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    // Light blue background for declaration text
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.rect(margin, yPosition - 2, pageWidth - 2 * margin, 140, 'F');
    
    const declarationText = `1. That according to my/our knowledge all information contained in this application is true and correct, and I/ we declare myself bound to all obligations, undertakings and information it contains or which may result from the Institution-client relationship established by this document.

2. Should the loan facilities or other Institution facility be granted to me/us, I/we declare and acknowledge that the following terms will apply to such facilities:
(a) The granting of the facilities shall be at the sole discretion of the Institution
(b) Any facility granted to me/us by the Institution may be cancelled at the mere notice by the Institution and any amount(s) then outstanding will be immediately due and payable, or become due and payable at the time indicated in such notice;
(c) I/we acknowledge that the interest will be payable on any amounts taken up under the facilities. The rate of interest is to be determined by the CML at its sole discretion and be calculated on the straight line on balance under the facility. Interest will be debited against the account on a date as the Institution immediately facility is availed;
(d) Unless otherwise agreed to in writing, CML shall be entitled to debit my/our account with normal service charges/OTHER charges as determined from time to time by the Institution at its own discretion;
(e) The Institution shall be entitled to vary the rate of interest from time to time without notice or reference to me/us. Differentiated rates of interest may be applied by the Institution to any transgression of the facilities;
(f) A fee will be payable on any part of the facility not taken up, such fee or the rate thereof to be determined and/or varied from time to time, at the Institution's sole discretion;
(g) Notwithstanding non-enforcement of these terms or any concession under this agreement, the Institution will not be deemed to have waived its rights hereunder;
(h) A certificate signed by the any manager or other competent official of the Institution (whose authority need not to be proved) shall be prima facie evidence of the amount of my indebtedness to the Institution at the date stipulated in such certificate, as well as of the rate of interest then applicable in respect of the facilities, to such an extent that the Institution may obtain Provisional Sentence or Summary judgement thereon.

3. I/we hereby consent to jurisdiction of the Courts in respect of any claim or action arising hereunder, irrespective of the fact that the amount claimed may be in excess of such jurisdiction, and elect the respective address(es) above as domicilium citandi et executandi for all purpose arising from this agreement.

4. I/we consent to payment of collection commission and legal fees on the attorney and client Scale, as well as search fees in respect of this document.

5. I/we consent that CML may make such enquiries including references to my/our past and employers and financial dealings with other financial institutions and creditors, as it considers necessary.`;

    const declarationLines = doc.splitTextToSize(declarationText, pageWidth - margin * 2);
    doc.text(declarationLines, margin + 2, yPosition);
    yPosition += declarationLines.length * 4.8 + 10;

    // Signature block (print-ready legal style)
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 4, pageWidth - 2 * margin, 28, 2, 2, 'F');
    yPosition = drawSignatureLine(doc, 'Signed:', margin + 4, yPosition + 2, pageWidth - 2 * margin - 8);
    yPosition = drawSignatureLine(doc, 'On This Day Of:', margin + 4, yPosition, pageWidth - 2 * margin - 8);
    yPosition = drawSignatureLine(doc, 'In The Year Of:', margin + 4, yPosition, pageWidth - 2 * margin - 8) + 4;

    // OFFICE USE PAGE
    doc.addPage();
    yPosition = margin;

    yPosition = drawDocumentTitleBlock(
      doc,
      'FOR OFFICE USE ONLY',
      pageWidth,
      margin,
      yPosition
    );

    // Income Details Verified section
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 3, pageWidth - 2 * margin, 12, 2, 2, 'F');
    
    doc.setFontSize(9);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    const verifiedLabelWidth = doc.getTextWidth('Income Details Verified');
    doc.text('Income Details Verified', margin + 3, yPosition + 2);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    doc.setLineWidth(0.5);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    const sigLineX = margin + 3 + verifiedLabelWidth + 5;
    doc.line(sigLineX, yPosition + 5, sigLineX + 50, yPosition + 5);
    doc.line(sigLineX + 90, yPosition + 5, sigLineX + 120, yPosition + 5);
    doc.text('Signature', sigLineX + 55, yPosition + 2);
    yPosition += 7;

    doc.line(sigLineX + 90, yPosition + 5, sigLineX + 120, yPosition + 5);
    doc.text('Date', sigLineX + 55, yPosition + 2);
    yPosition += 12;

    doc.setFontSize(9);
    doc.text('Any special conditions attached to the loan', margin, yPosition);
    yPosition += 5;
    yPosition = drawBlankLines(doc, margin, yPosition, pageWidth - margin * 2, 4);
    yPosition += 5;

    // Checklist header
    doc.setFont('times', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('CHECKLIST FOR TICKING OFF AND INITIALLING BY THE OFFICER TO VERIFY COMPLIANCE:', margin, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 8;

    // Table header with blue background
    doc.setFillColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.rect(margin, yPosition - 3, pageWidth - 2 * margin, 6, 'F');
    doc.setFontSize(8);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.white.r, COLORS.white.g, COLORS.white.b);
    // Align table headers properly
    doc.text('ITEM VERIFIED', margin + 2, yPosition);
    doc.text('YES', margin + 50, yPosition);
    doc.text('NO', margin + 65, yPosition);
    doc.text('INITIAL(S)', margin + 80, yPosition);
    doc.text('SIGNATURE', margin + 120, yPosition);
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 7;

    const checklist = [
      '1. Identification',
      '2. Employment details',
      '3. Credit check',
      '4. Financial details',
      '5. Personal Income & Expenditure',
      '6. Citizenship',
      '7. Security',
      '8. Loan Agreement',
      '9. Income Details',
      '10. Confirmation of payroll Deduction',
      '11. Undertaking by employer',
      '12. Other Financial Obligations',
      '13. Completed Application Form',
      '14. Signature of Applicant',
      '15. Acknowledgment of debt',
    ];

    doc.setFont('times', 'normal');
    let rowIndex = 0;
    for (const item of checklist) {
      // Alternate row colors
      if (rowIndex % 2 === 0) {
        doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
        doc.rect(margin, yPosition - 3, pageWidth - 2 * margin, 5, 'F');
      }
      doc.text(item, margin + 2, yPosition);
      doc.setLineWidth(0.4);
      doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
      // Align checkboxes and lines with header columns
      doc.line(margin + 48, yPosition + 1, margin + 58, yPosition + 1);
      doc.line(margin + 63, yPosition + 1, margin + 73, yPosition + 1);
      doc.line(margin + 78, yPosition + 1, margin + 115, yPosition + 1);
      doc.line(margin + 118, yPosition + 1, pageWidth - margin, yPosition + 1);
      yPosition += 6;
      rowIndex++;
    }

    yPosition += 8;
    // Checked By section with light blue background
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 3, pageWidth - 2 * margin, 20, 2, 2, 'F');
    
    doc.setFontSize(9);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('CHECKED BY', margin + 3, yPosition + 2);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    doc.setLineWidth(0.5);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    // Align signature lines properly
    const checkedByLabelWidth = doc.getTextWidth('CHECKED BY');
    const sigLine1X = margin + 3 + checkedByLabelWidth + 5;
    doc.line(sigLine1X, yPosition + 5, sigLine1X + 65, yPosition + 5);
    doc.line(sigLine1X + 105, yPosition + 5, pageWidth - margin - 3, yPosition + 5);
    doc.text('(Loan Officer)', sigLine1X + 70, yPosition + 2);
    doc.text('(Chief Operating Officer)', sigLine1X + 110, yPosition + 2);
    yPosition += 10;

    doc.line(sigLine1X, yPosition + 5, sigLine1X + 65, yPosition + 5);
    doc.line(sigLine1X + 105, yPosition + 5, pageWidth - margin - 3, yPosition + 5);
    doc.text('(Date)', sigLine1X + 70, yPosition + 2);
    doc.text('(Date)', sigLine1X + 110, yPosition + 2);

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Loan Application Form',
      application.application_number
    );

    const fileName = `LOAN-APPLICATION-FORM-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw new Error('Failed to generate PDF. Please try again.');
  }
}

/**
 * Calculate expiry date from approval date + term months
 */
function calculateExpiryDate(approvedAt: string | null, term: number): string {
  if (approvedAt) {
    const approvedDate = new Date(approvedAt);
    const expiryDate = new Date(approvedDate);
    expiryDate.setMonth(expiryDate.getMonth() + term);
    return formatDate(expiryDate.toISOString());
  }
  // If not approved, use current date + term
  const currentDate = new Date();
  const expiryDate = new Date(currentDate);
  expiryDate.setMonth(expiryDate.getMonth() + term);
  return formatDate(expiryDate.toISOString());
}

/**
 * Generate Facility Offer Letter PDF
 */
export async function generateFacilityOfferLetterPDF(
  application: LoanApplicationWithRelations,
  _groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    // ==================== PAGE 1 ====================
    // Date
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    doc.text('Date: __________________', margin, yPosition);
    const currentDate = formatDate(new Date().toISOString());
    doc.text(currentDate, margin + 20, yPosition);
    yPosition += 8;

    // Name
    doc.text('Name: ____________________________', margin, yPosition);
    const clientName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    if (clientName) {
      doc.text(clientName, margin + 20, yPosition);
    }
    yPosition += 6;

    // Address (multi-line)
    doc.text('Address: _________________', margin, yPosition);
    if (client.address) {
      const addressLines = doc.splitTextToSize(client.address, pageWidth - margin - 50);
      doc.text(addressLines, margin + 25, yPosition);
      yPosition += addressLines.length * 5;
    } else {
      yPosition += 6;
    }
    doc.text('_________________', margin + 25, yPosition);
    yPosition += 6;
    doc.text('_________________', margin + 25, yPosition);
    yPosition += 8;

    // ATTENTION
    doc.text('ATTENTION:', margin, yPosition);
    yPosition += 6;

    // Dear Sir/Madam
    doc.text('Dear Sir/Madam', margin, yPosition);
    yPosition += 8;

    yPosition = drawDocumentTitleBlock(
      doc,
      'FACILITY OFFER LETTER',
      pageWidth,
      margin,
      yPosition,
      'Term Loan Facility'
    );

    // Introduction paragraph
    const introText = 'We refer to your letter requesting for a term loan facility and are pleased to advise that the institution has agreed to grant the facilities subject to the terms and conditions below as well as the general terms and conditions on this offer letter:';
    yPosition = drawBodyParagraph(doc, introText, margin, yPosition, pageWidth - 2 * margin, 4.9) + 4;

    // Section 1: PARTIES
    yPosition = drawSectionHeader(doc, '1) PARTIES', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('1.1', margin + 5, yPosition);
    const customerName = `${client.first_name || ''} ${client.last_name || ''}`.trim() || '____________________________';
    doc.text(customerName, margin + 15, yPosition);
    doc.text('(The Customer)', margin + 15 + doc.getTextWidth(customerName) + 5, yPosition);
    yPosition += 6;

    doc.text('2.2 PLATINUM FINANCE LIMITED (The Finance Institution)', margin + 5, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 50) {
      doc.addPage();
      yPosition = margin;
    }

    // ==================== PAGE 2 ====================
    // Section 2: FACILITY AND AMOUNT
    yPosition = drawSectionHeader(doc, '2) FACILITY AND AMOUNT', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('2.1. Loan Facility– MK', margin + 5, yPosition);
    const loanAmount = formatCurrency(application.amount);
    const amountText = `MK ${loanAmount}`;
    doc.text(amountText, margin + 60, yPosition);
    yPosition += 10;

    // Section 3: GENERAL TERMS AND CONDITIONS
    yPosition = drawSectionHeader(doc, '3. GENERAL TERMS AND CONDITIONS APPLICABLE TO TERM LOANS', margin, yPosition, pageWidth - 2 * margin);
    
    const terms = [
      '3.1 Facilities may be terminated by the Institution by written notice to that effect, either forthwith or from any subsequent date stated in that notice, in which event the facilities in question are cancelled and any indebtedness to the Institution becomes either payable immediately if the facilities are terminated forthwith, or otherwise on the date stated in that notice.',
      '3.2 Each of the terms and conditions of this offer letter shall be severable and distinct from one another and if one or more of them is invalid or unenforceable, the remaining provisions shall not be affected in any way.',
      '3.3 Interest shall be payable at a rate which shall initially be determined and may subsequently be altered from time to time by the Institution at its discretion. Such interest shall:-',
      '• Be calculated on the basis of a 30 days monthly.',
      '3.4 Rates of interest quoted or determined initially or altered subsequently by the Institution apply to the utilization of facilities within the limit(s) agreed to by the Institution in writing. Any indebtedness to the Institution in excess of the limit(s) agreed by the Institution in writing may be subject to interest charges at such higher rate(s) as the Institution may determine at its discretion at the time when such indebtedness is incurred and/ or at any time thereafter.',
      '3.5 The amount of the indebtedness at any time and the fact that such indebtedness (including any interest and the rate at which and the period for which interest is calculable) is due may be determined and proved by a certificate stating the same signed by any Manager or Officer of the Institution, whose appointment and authority to sign need not be proved. Such certificate shall be prima facie proof of the facts stated therein.',
      '3.6 The Institution shall at its discretion be entitled to vary any of the terms and conditions from time to time on written notice to the Customer, and no such variation and no agreement inconsistent therewith shall be of any effect unless it is recorded in writing and is signed on behalf of the Institution by one of its authorized officials.',
      '3.7 Any security provided may be, if realized, appropriated against any indebtedness of the Customer to the Institution, at the Institution\'s sole discretion notwithstanding that such indebtedness may be expressed in a currency other than the currency received by the Institution in realization thereof.',
      '3.8 Any change in the direct or indirect ownership and/ or control of the Customer to whom the facilities are accorded or any such change in respect of any guarantor for the Customer\'s indebtedness to the Institution must be advised to the Institution by the Customer in writing as soon as the proposed or actual change becomes known to the Customer.',
      '3.9 Facilities hereby extended by the Institution are to be availed of by the Customer solely within the boundaries of Malawi.',
      '3.10 All costs and other charges necessarily incurred by the Institution and arising out of or by reason of the facilities accorded by the Institution to the Customer (including legal charges on a full indemnity basis, stamp duties and costs and expenses which the Institution may incur in taking action for recovery of any indebtedness by the Customer to the Institution), will be payable by the Customer to the Institution on demand.',
      '3.11 The Institution will not be liable for any failure to perform caused by reasons beyond the Institution\'s control or resulting directly or indirectly from the action or inaction of the Government, any Government Authority, or any riot, strike, boycott, blockade, act of God, revolution, civil strike or any change in legislation or extreme change in market conditions.',
      '3.12 The Customer shall not be entitled to assign all or any part of its rights, obligations or benefits hereunder without the prior consent of the Institution.',
      '3.13 Until the Facilities are terminated or whilst any amount committed remains outstanding, the Customer covenants with the Institution to:',
      '• Provide to the Institution with such other information concerning the affairs of the Customer as the Institution may reasonably require.',
      '• Comply at all times with statutory enactments as may be amended from time to time and agrees that the facilities shall be governed and construed in accordance with the laws of Malawi.',
      '3.14 The Customer agrees not to:-',
      '• Sign guarantees in favor of any party;',
      'Without the prior consent of the Institution.',
      '3.16 Upon the happening of any of the following events an Event of Default shall be deemed to have Occurred and the facilities then outstanding and all charges accrued thereon shall become immediately Due and payable upon the Institution\'s first demand in writing:-',
      '• The Customer fails to comply with any of its obligations hereunder;',
      '• If an order is made or an effective resolution is passed for the winding up, receivership or dissolution of the Customer;',
      '• The Customer is in default under any agreement to which it is party (whether as principal or guarantor ) in respect of borrowed money or otherwise and is obliged to repay any amount borrowed by prior to the stated maturity thereof by reason of default:',
      '• The Customer becomes unable to pay its debts in normal course:',
      '• The beneficial ownership or control of the Customer is transferred in whole or part to another party which is unacceptable to the Institution:',
      '• In the event that a Material Adverse change has occurred in the financial conditions, results of operations or business of the Customer, the Institution reserves the right to immediately call for cash cover for the full extent of the Customer`s indebtedness to the Institution, inclusive of contingent liabilities. \'Material Adverse Change" shall mean a material adverse change in the Institution`s option and agreed by the Customer. If the Customer should not agree within 14 days of being notified by the Institution that a material adverse Change has taken place, then the matter shall be referred to the Institution`s auditors for their opinion and the Customer agrees that the opinion of the Institution`s auditors shall be final and binding:',
      '• It becomes unlawful or impossible for the Institution to provide or any of them, or any security required ceases to be valid, legal, enforceable and binding.',
    ];

    doc.setFontSize(9);
    for (const term of terms) {
      const termLines = doc.splitTextToSize(term, pageWidth - 2 * margin - 5);
      doc.text(termLines, margin + 5, yPosition);
      yPosition += termLines.length * 4.8;
      
      if (yPosition > pageHeight - 30) {
        doc.addPage();
        yPosition = margin;
      }
    }

    // ==================== PAGE 3 ====================
    // Section 4: FACILITY PURPOSE
    yPosition += 5;
    if (yPosition > pageHeight - 50) {
      doc.addPage();
      yPosition = margin;
    }
    
    yPosition = drawSectionHeader(doc, '4) FACILITY PURPOSE', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    const facilityPurpose = application.notes || application.product?.name || '';
    if (facilityPurpose) {
      const purposeLines = doc.splitTextToSize(facilityPurpose, pageWidth - 2 * margin);
      doc.text(purposeLines, margin, yPosition);
      yPosition += purposeLines.length * 5 + 3;
    } else {
      yPosition += 6;
    }
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin, yPosition, pageWidth - margin, yPosition);
    yPosition += 3;
    doc.line(margin, yPosition, pageWidth - margin, yPosition);
    yPosition += 8;

    // ==================== PAGE 4 ====================
    // Section 5: PERIOD & REPAYMENT
    if (yPosition > pageHeight - 80) {
      doc.addPage();
      yPosition = margin;
    }
    
    yPosition = drawSectionHeader(doc, '5) PERIOD & REPAYMENT', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('The facility will run for a period of', margin, yPosition);
    const termMonths = application.term.toString();
    doc.text(termMonths, margin + 60, yPosition);
    doc.text('months and will expire on', margin + 60 + doc.getTextWidth(termMonths) + 3, yPosition);
    
    yPosition += 6;
    const expiryDate = calculateExpiryDate(application.approved_at, application.term);
    doc.text('____________________', margin, yPosition);
    doc.text(expiryDate, margin + 2, yPosition);
    
    yPosition += 6;
    doc.text('with', margin, yPosition);
    const numPayments = application.term.toString();
    doc.text(numPayments, margin + 10, yPosition);
    doc.text('payments in installments of MK', margin + 10 + doc.getTextWidth(numPayments) + 3, yPosition);
    const monthlyPayment = formatCurrency(application.monthly_payment);
    doc.text(`MK ${monthlyPayment}`, margin + 10 + doc.getTextWidth(numPayments) + doc.getTextWidth('payments in installments of MK') + 5, yPosition);
    yPosition += 10;

    // ==================== PAGE 5 ====================
    // Section 6: PRICING
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }
    
    yPosition = drawSectionHeader(doc, '6) PRICING', margin, yPosition, pageWidth - 2 * margin);
    
    // 6.1 INTEREST RATE
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('6.1 INTEREST RATE', margin + 5, yPosition);
    yPosition += 6;
    
    doc.setFont('times', 'normal');
    doc.text('Interest for the loan will be charged at', margin + 5, yPosition);
    const interestRate = application.interest_rate.toFixed(2);
    doc.text(`${interestRate}%`, margin + 5 + doc.getTextWidth('Interest for the loan will be charged at') + 3, yPosition);
    doc.text('per month at reducing balance and other charges at', margin + 5 + doc.getTextWidth('Interest for the loan will be charged at') + doc.getTextWidth(`${interestRate}%`) + 5, yPosition);
    
    yPosition += 6;
    // Calculate other charges percentage
    const otherChargesPercent = application.processing_fee > 0 
      ? ((application.processing_fee / application.amount) * 100).toFixed(2)
      : '0.00';
    doc.text(`${otherChargesPercent}%`, margin + 5, yPosition);
    doc.text('per month making accumulative Interest', margin + 5 + doc.getTextWidth(`${otherChargesPercent}%`) + 3, yPosition);
    const accumulativeInterest = (parseFloat(interestRate) + parseFloat(otherChargesPercent)).toFixed(2);
    doc.text(`${accumulativeInterest}%`, margin + 5 + doc.getTextWidth(`${otherChargesPercent}%`) + doc.getTextWidth('per month making accumulative Interest') + 5, yPosition);
    doc.text('per month.', margin + 5 + doc.getTextWidth(`${otherChargesPercent}%`) + doc.getTextWidth('per month making accumulative Interest') + doc.getTextWidth(`${accumulativeInterest}%`) + 5, yPosition);
    
    yPosition += 6;
    doc.text('Please note that Interest rates are subject to change when at any time at the Institution\'s sole discretion.', margin + 5, yPosition);
    yPosition += 8;

    // 6.2 ARRANGEMENT FEES
    doc.setFont('times', 'bold');
    doc.text('6.2 ARRANGEMENT FEES', margin + 5, yPosition);
    yPosition += 6;
    
    doc.setFont('times', 'normal');
    doc.text('Arrangement fees on the loan amount to MK', margin + 5, yPosition);
    const arrangementFee = formatCurrency(application.processing_fee);
    doc.text(`MK ${arrangementFee}`, margin + 5 + doc.getTextWidth('Arrangement fees on the loan amount to MK') + 3, yPosition);
    doc.text('upfront.', margin + 5 + doc.getTextWidth('Arrangement fees on the loan amount to MK') + doc.getTextWidth(`MK ${arrangementFee}`) + 5, yPosition);
    yPosition += 10;

    // ==================== PAGE 6 ====================
    // Section 7: OTHER CHARGES
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }
    
    yPosition = drawSectionHeader(doc, '7) OTHER CHARGES', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('will be recovered', margin + 5, yPosition);
    yPosition += 8;
    
    const otherChargesText = 'The Customer shall bear all charges, expenses and costs (including legal) incurred by the Institution in relation to the granting, recovery, termination and enforcement of the facilities or realization of any collateral.';
    const otherChargesLines = doc.splitTextToSize(otherChargesText, pageWidth - 2 * margin - 5);
    doc.text(otherChargesLines, margin + 5, yPosition);
    yPosition += otherChargesLines.length * 5 + 8;

    // Section 8: SECURITY
    yPosition = drawSectionHeader(doc, '8) SECURITY', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('8.1.1 Property/Vehicle', margin + 5, yPosition);
    const securityDetails = application.collateral_type || '';
    if (securityDetails) {
      doc.setFont('times', 'bold');
      doc.text(securityDetails, margin + 5 + doc.getTextWidth('8.1.1 Property/Vehicle') + 5, yPosition);
      if (application.collateral_value) {
        doc.text(` - MK ${formatCurrency(application.collateral_value)}`, margin + 5 + doc.getTextWidth('8.1.1 Property/Vehicle') + doc.getTextWidth(securityDetails) + 7, yPosition);
      }
    }
    yPosition += 10;

    // Credit Reference Bureau notice
    doc.setFontSize(9);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('NOTE:', margin + 5, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 6;
    
    const creditBureauText = 'Kindly note that the Institution may submit the Customer\'s account details (both positive and negative) and any outstanding debt at any time to the Credit Reference Bureau Malawi. The Institution shall have the sole right not to notify you of the action taken and the Institution shall not be held liable for the consequences of such action.';
    const creditBureauLines = doc.splitTextToSize(creditBureauText, pageWidth - 2 * margin - 5);
    doc.text(creditBureauLines, margin + 5, yPosition);
    yPosition += creditBureauLines.length * 4.8 + 5;
    
    const demandText = 'Notwithstanding the foregoing arrangements, the facilities remain repayable on demand and in accordance with normal lending Practice.';
    const demandLines = doc.splitTextToSize(demandText, pageWidth - 2 * margin - 5);
    doc.text(demandLines, margin + 5, yPosition);
    yPosition += demandLines.length * 4.8 + 5;
    
    const acceptanceText = 'Please note that the extension is subject to the Customer\'s acceptance and acknowledgement of terms and conditions outlined herein above. Kindly provide us with the enclosed duplicate of this letter, signed and initialed on every page by authorized signatories in accordance with a signing mandate lodged with the Institution; as confirmation of the Customer\'s acceptance of all terms and conditions contained therein.';
    const acceptanceLines = doc.splitTextToSize(acceptanceText, pageWidth - 2 * margin - 5);
    doc.text(acceptanceLines, margin + 5, yPosition);
    yPosition += acceptanceLines.length * 4.8 + 5;
    
    const validityText = 'This Letter of Offer remains valid for 48 hours after which it will lapse unless an extension has been agreed to in writing by the Institution.';
    const validityLines = doc.splitTextToSize(validityText, pageWidth - 2 * margin - 5);
    doc.text(validityLines, margin + 5, yPosition);
    yPosition += validityLines.length * 4.8 + 10;

    // ==================== PAGE 7 ====================
    // Signatures
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }
    
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    doc.text('Yours faithfully,', margin, yPosition);
    yPosition += 8;
    doc.text('For and on Behalf of Platinum Finance Limited', margin, yPosition);
    yPosition += 10;

    // CEO and Credits Officer signatures
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    const sigStartX = margin + 5;
    const sigWidth = 65;
    const sigGap = 40;
    
    doc.text('CHIEF EXECUTIVE OFFICER', sigStartX, yPosition);
    doc.text('CREDITS OFFICER', sigStartX + sigWidth + sigGap, yPosition);
    yPosition += 6;
    
    doc.line(sigStartX, yPosition, sigStartX + sigWidth, yPosition);
    doc.line(sigStartX + sigWidth + sigGap, yPosition, sigStartX + sigWidth + sigGap + sigWidth, yPosition);
    yPosition += 15;

    // Customer's Acceptance
    if (yPosition > pageHeight - 80) {
      doc.addPage();
      yPosition = margin;
    }
    
    doc.setFontSize(11);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('CUSTOMER\'S ACCEPTANCE', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 8;
    
    doc.setFontSize(10);
    const acceptanceStatement = 'I hereby confirm my agreement with, and acceptance of, the foregoing and undertake to carry out the obligations set out herein';
    const acceptanceStatementLines = doc.splitTextToSize(acceptanceStatement, pageWidth - 2 * margin);
    doc.text(acceptanceStatementLines, margin, yPosition);
    yPosition += acceptanceStatementLines.length * 5 + 8;
    
    // Name
    doc.text('Name………………………………………………………..', margin, yPosition);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 25, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    // Position
    doc.text('Position……………………………………………………...', margin, yPosition);
    doc.line(margin + 30, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    // Signature
    doc.text('Signature…………………………………………………...', margin, yPosition);
    doc.line(margin + 35, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    // Date
    doc.text('Date………………………………………………………...', margin, yPosition);
    doc.line(margin + 20, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    // STAMP
    doc.text('STAMP', margin, yPosition);
    yPosition += 10;
    
    // Witness section
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Witness Name:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 35, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Signature:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 30, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Occupation:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 35, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Cell:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 20, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Date:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 20, yPosition + 1, pageWidth - margin, yPosition + 1);

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Facility Offer Letter',
      application.application_number
    );

    const fileName = `FACILITY-OFFER-LETTER-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating Facility Offer Letter PDF:', error);
    throw new Error('Failed to generate Facility Offer Letter PDF. Please try again.');
  }
}

/**
 * Get title prefix - prefer client.title, fallback to inference from marital status/gender
 */
function getTitlePrefix(
  clientTitle: 'Prof' | 'Dr' | 'Mr' | 'Mrs' | 'Ms' | null | undefined,
  maritalStatus: string | null | undefined,
  gender: 'male' | 'female' | 'other' | null | undefined
): string {
  // Use explicit title if available
  if (clientTitle) return clientTitle;
  
  // Infer from gender and marital status
  if (gender === 'male') return 'Mr';
  if (gender === 'female') {
    if (maritalStatus === 'married') return 'Mrs';
    return 'Ms';
  }
  
  // Fallback to marital status inference (legacy)
  if (maritalStatus === 'married') return 'Mrs';
  if (maritalStatus === 'single') return 'Mr';
  
  return '';
}

/**
 * Generate Loan Agreement Form PDF
 */
export async function generateLoanAgreementFormPDF(
  application: LoanApplicationWithRelations,
  _groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'LOAN AGREEMENT FORM',
      pageWidth,
      margin,
      yPosition
    );

    // Agreement date and parties
    const agreementDate = application.approved_at ? formatDate(application.approved_at) : formatDate(new Date().toISOString());
    yPosition = drawBodyParagraph(
      doc,
      `This AGREEMENT is dated (${agreementDate}) and made between:`,
      margin,
      yPosition,
      pageWidth - 2 * margin
    ) + 3;

    // Lender
    doc.text('(1) PLATINUM FINANCE LIMITED (Herein referred to as the Lender) registration', margin + 5, yPosition);
    yPosition += 5;
    doc.text('MCA022/20 of, P.O Box 3383, Lilongwe. Malawi. Central Africa.', margin + 5, yPosition);
    yPosition += 6;

    // Borrower
    doc.text('And (2) Prof/Dr/Mr/Mrs', margin + 5, yPosition);
    const titlePrefix = getTitlePrefix(client.title, client.marital_status, client.gender);
    const borrowerName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    if (titlePrefix) {
      doc.text(titlePrefix, margin + 5 + doc.getTextWidth('And (2) Prof/Dr/Mr/Mrs') + 2, yPosition);
    }
    if (borrowerName) {
      doc.text(borrowerName, margin + 5 + doc.getTextWidth('And (2) Prof/Dr/Mr/Mrs') + (titlePrefix ? doc.getTextWidth(titlePrefix) + 2 : 0) + 2, yPosition);
    }
    doc.text('(Herein referred to as the borrower)', margin + 5, yPosition + 5);
    yPosition += 10;

    // IT IS AGREED as follows
    doc.setFont('times', 'bold');
    doc.text('IT IS AGREED as follows:', margin, yPosition);
    yPosition += 8;

    // Section 1: DEFINITIONS AND INTERPRETATIONS
    yPosition = drawSectionHeader(doc, '1. DEFINITIONS AND INTERPRETATIONS', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('•', margin + 5, yPosition);
    doc.text('\'Application form\' means the application form submitted by the applicant for a', margin + 10, yPosition);
    yPosition += 5;
    doc.text('microfinance loan for economic upliftment.', margin + 10, yPosition);
    yPosition += 6;
    
    doc.text('•', margin + 5, yPosition);
    doc.text('\'Available amount\' means the amount under this Agreement given by Platinum', margin + 10, yPosition);
    yPosition += 5;
    doc.text('Microfinance Limited to Prof/Dr/Mr/Mrs', margin + 10, yPosition);
    if (titlePrefix) {
      doc.text(titlePrefix, margin + 10 + doc.getTextWidth('Microfinance Limited to Prof/Dr/Mr/Mrs') + 2, yPosition);
    }
    if (borrowerName) {
      doc.text(borrowerName, margin + 10 + doc.getTextWidth('Microfinance Limited to Prof/Dr/Mr/Mrs') + (titlePrefix ? doc.getTextWidth(titlePrefix) + 2 : 0) + 2, yPosition);
    }
    yPosition += 5;
    doc.text('for the purpose of economic upliftment.', margin + 10, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 2: THE FACILITY
    yPosition = drawSectionHeader(doc, '2. THE FACILITY', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('2.1 Subject to the terms of this Agreement, will advance the sum of', margin + 5, yPosition);
    const loanAmount = formatCurrency(application.amount);
    doc.text(`(MK ${loanAmount})`, margin + 5 + doc.getTextWidth('2.1 Subject to the terms of this Agreement, will advance the sum of') + 2, yPosition);
    yPosition += 5;
    doc.text('the sums to be used only for the business plan/Purpose identified in the Application form as agreed by the parties.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('2.2 The loan period will start on', margin + 5, yPosition);
    const startDate = application.approved_at ? formatDate(application.approved_at) : formatDate(new Date().toISOString());
    doc.text(startDate, margin + 5 + doc.getTextWidth('2.2 The loan period will start on') + 2, yPosition);
    doc.text('and continue for a period of', margin + 5 + doc.getTextWidth('2.2 The loan period will start on') + doc.getTextWidth(startDate) + 4, yPosition);
    yPosition += 5;
    doc.text(`${application.term}`, margin + 5, yPosition);
    doc.text('months until', margin + 5 + doc.getTextWidth(`${application.term}`) + 2, yPosition);
    const endDate = calculateExpiryDate(application.approved_at, application.term);
    doc.text(endDate, margin + 5 + doc.getTextWidth(`${application.term}`) + doc.getTextWidth('months until') + 4, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 120) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 3: CONDITIONS OF UTILISATION
    yPosition = drawSectionHeader(doc, '3. CONDITIONS OF UTILISATION', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const borrowerTitleName = titlePrefix ? `${titlePrefix} ${borrowerName}` : borrowerName || '_________________';
    doc.text('3.1.', margin + 5, yPosition);
    doc.text('Prof/Dr/Mr/Mrs', margin + 5 + doc.getTextWidth('3.1.') + 2, yPosition);
    if (borrowerTitleName) {
      doc.text(borrowerTitleName, margin + 5 + doc.getTextWidth('3.1.') + doc.getTextWidth('Prof/Dr/Mr/Mrs') + 4, yPosition);
    } else {
      doc.text('_________________', margin + 5 + doc.getTextWidth('3.1.') + doc.getTextWidth('Prof/Dr/Mr/Mrs') + 4, yPosition);
    }
    doc.text('agrees to verify his identification and sources', margin + 5, yPosition + 5);
    yPosition += 10;
    doc.text('of current income prior to the advancement of the loan.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('3.2.', margin + 5, yPosition);
    doc.text('Prof/Dr/Mr/ Mrs', margin + 5 + doc.getTextWidth('3.2.') + 2, yPosition);
    if (borrowerTitleName) {
      doc.text(borrowerTitleName, margin + 5 + doc.getTextWidth('3.2.') + doc.getTextWidth('Prof/Dr/Mr/ Mrs') + 4, yPosition);
    } else {
      doc.text('_________________', margin + 5 + doc.getTextWidth('3.2.') + doc.getTextWidth('Prof/Dr/Mr/ Mrs') + 4, yPosition);
    }
    doc.text('does not have any outstanding loans at present', margin + 5, yPosition + 5);
    yPosition += 10;
    doc.text('or any outstanding loans at present which the lender is not aware of', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('3.3 Platinum shall revoke its surety on two grounds;', margin + 5, yPosition);
    yPosition += 6;
    doc.text('A. When the loan is not being serviced', margin + 10, yPosition);
    yPosition += 5;
    doc.text('B. when the loan period has elapsed', margin + 10, yPosition);
    yPosition += 8;
    
    doc.text('3.4. In the event of continued default for a period exceeding 2 months, Platinum finance', margin + 5, yPosition);
    yPosition += 5;
    doc.text('Limited will have to sell assigned surety to realize its losses.', margin + 5, yPosition);
    yPosition += 6;
    doc.text('A. Where a deficit has been registered after sell of surety Platinum Finance Limited will', margin + 10, yPosition);
    yPosition += 5;
    doc.text('demand the balance to cover its losses in full.', margin + 10, yPosition);
    yPosition += 5;
    doc.text('B. Where a surplus has been registered Platinum Finance Limited will give the balance', margin + 10, yPosition);
    yPosition += 5;
    doc.text('to the owner after deduction of all costs.', margin + 10, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 4: REPAYMENTS
    yPosition = drawSectionHeader(doc, '4. REPAYMENTS', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('4.1. The borrower shall repay the loan in equal instalments every month for', margin + 5, yPosition);
    doc.text(`${application.term}`, margin + 5 + doc.getTextWidth('4.1. The borrower shall repay the loan in equal instalments every month for') + 2, yPosition);
    doc.text('month/s', margin + 5 + doc.getTextWidth('4.1. The borrower shall repay the loan in equal instalments every month for') + doc.getTextWidth(`${application.term}`) + 4, yPosition);
    yPosition += 8;
    
    doc.text('4.2. A Repayment schedule is attached, herewith', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('4.3. A default interest 0f MK 1,000 daily or 5% per month shall be charged.', margin + 5, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 120) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 5: REPRESENTATIONS AND UNDERTAKINGS
    yPosition = drawSectionHeader(doc, '5. REPRESENTATIONS AND UNDERTAKINGS', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Each of the events or circumstances set out below in Clause 6 is an Event of Default', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('5.1 The borrower represents that the entire sum borrowed under this Agreement shall be', margin + 5, yPosition);
    yPosition += 5;
    doc.text('for the purposes of purchasing capital items and stock as identified in the Application', margin + 5, yPosition);
    yPosition += 5;
    const purpose = application.notes || application.product?.name || '';
    if (purpose) {
      doc.text(`Form and shall not be used for any other purposes. Purpose: ${purpose}`, margin + 5, yPosition);
    } else {
      doc.text('Form and shall not be used for any other purposes.', margin + 5, yPosition);
    }
    yPosition += 8;
    
    doc.text('5.2 The borrower undertakes not to sell any of the machinery, vehicle or stock or items', margin + 5, yPosition);
    yPosition += 5;
    doc.text('purchased by way of this loan Agreement without the prior written consent of', margin + 5, yPosition);
    yPosition += 5;
    doc.text('Platinum finance Limited.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('5.3 The borrower undertakes to provide Platinum Finance Limited with financial', margin + 5, yPosition);
    yPosition += 5;
    doc.text('statements and figures as agreed between the parties every', margin + 5, yPosition);
    if (application.financial_statements_frequency) {
      doc.text(`${application.financial_statements_frequency}`, margin + 5 + doc.getTextWidth('statements and figures as agreed between the parties every') + 2, yPosition);
    } else {
      doc.text('_____', margin + 5 + doc.getTextWidth('statements and figures as agreed between the parties every') + 2, yPosition);
    }
    doc.text('months.', margin + 5 + doc.getTextWidth('statements and figures as agreed between the parties every') + (application.financial_statements_frequency ? doc.getTextWidth(`${application.financial_statements_frequency}`) : doc.getTextWidth('_____')) + 4, yPosition);
    yPosition += 8;
    
    doc.text('5.4 The borrower represents that no Event of Default is continuing or might reasonably', margin + 5, yPosition);
    yPosition += 5;
    doc.text('be expected', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('5.5 Any factual information provided by the borrower is true and accurate in all material', margin + 5, yPosition);
    yPosition += 5;
    doc.text('aspects as at the date it was provided.', margin + 5, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 100) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 6: EVENTS OF DEFAULT
    yPosition = drawSectionHeader(doc, '6. EVENTS OF DEFAULT', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('Each of the events or circumstances set out below in Clause 6 is an Event of Default', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('6.1 Non- Payment. The borrower does not pay on the due date any amount payable unless', margin + 5, yPosition);
    yPosition += 5;
    doc.text('the failure to pay is caused by administrative or technical error, or payment is made', margin + 5, yPosition);
    yPosition += 5;
    doc.text('within 5 days of the due date.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('6.2 Any requirement under Clause 5 is not met.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('6.3 Misrepresentation. Any representation or statement made by the borrower is incorrect', margin + 5, yPosition);
    yPosition += 5;
    doc.text('or misleading in any material aspect when made or deemed to be made.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('6.4 Insolvency. The borrower is unable or admits to inability to pay his or her debts as', margin + 5, yPosition);
    yPosition += 5;
    doc.text('they fall due, suspends making payments on any of its debts or, by reason of actual or', margin + 5, yPosition);
    yPosition += 5;
    doc.text('anticipated financial difficulties, commences negotiations with one or more of its', margin + 5, yPosition);
    yPosition += 5;
    doc.text('creditors with a view to rescheduling any of its indebtedness.', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('6.5 Unlawfulness. It is or becomes unlawful for a borrower or lender to perform any of its', margin + 5, yPosition);
    yPosition += 5;
    doc.text('obligations under the Agreement.', margin + 5, yPosition);
    yPosition += 6;
    
    doc.setFont('times', 'bold');
    doc.text('Acceleration. On and at any time after the occurrence of an Event of Default the', margin + 5, yPosition);
    yPosition += 5;
    doc.setFont('times', 'normal');
    doc.text('lender may:', margin + 5, yPosition);
    yPosition += 5;
    doc.text('a) Declare some or all of the loan immediately due', margin + 10, yPosition);
    yPosition += 5;
    doc.text('b) Declare the amounts outstanding payable on demand', margin + 10, yPosition);
    yPosition += 10;

    // Check if we need a new page
    if (yPosition > pageHeight - 80) {
      doc.addPage();
      yPosition = margin;
    }

    // Section 7: GOVERNING LAW AND ENFORCEMENT
    yPosition = drawSectionHeader(doc, '7. GOVERNING LAW AND ENFORCEMENT', margin, yPosition, pageWidth - 2 * margin);
    
    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('7.1 This Agreement is governed by Malawi Law', margin + 5, yPosition);
    yPosition += 8;
    
    doc.text('7.2 The courts of Malawi have exclusive jurisdiction to settle any dispute arising out of or', margin + 5, yPosition);
    yPosition += 5;
    doc.text('connection with this Agreement', margin + 5, yPosition);
    yPosition += 12;

    // Signatures Section
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Name of Lender:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    doc.line(margin + 45, yPosition + 1, pageWidth - margin, yPosition + 1);
    doc.text('PLATINUM FINANCE LIMITED', margin + 47, yPosition - 2);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Signature (1)', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 35, yPosition + 1, margin + 100, yPosition + 1);
    doc.setFont('times', 'bold');
    doc.text('PRINT NAME', margin + 105, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 105 + doc.getTextWidth('PRINT NAME') + 3, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Signature (2)', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 35, yPosition + 1, margin + 100, yPosition + 1);
    doc.setFont('times', 'bold');
    doc.text('PRINT NAME', margin + 105, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 105 + doc.getTextWidth('PRINT NAME') + 3, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 10;
    
    doc.setFont('times', 'bold');
    doc.text('Name of Borrower:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 45, yPosition + 1, pageWidth - margin, yPosition + 1);
    if (borrowerName) {
      doc.text(borrowerName, margin + 47, yPosition - 2);
    }
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Signature:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 30, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 10;
    
    doc.setFont('times', 'bold');
    doc.text('Name of Witness:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 45, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Signature:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 30, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Residential Address:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 50, yPosition + 1, pageWidth - margin, yPosition + 1);
    if (client.address) {
      doc.text(client.address, margin + 52, yPosition - 2);
    }
    yPosition += 8;
    
    doc.setFont('times', 'bold');
    doc.text('Phone Number:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.line(margin + 40, yPosition + 1, pageWidth - margin, yPosition + 1);
    if (client.main_phone) {
      doc.text(client.main_phone, margin + 42, yPosition - 2);
    }

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Loan Agreement Form',
      application.application_number
    );

    const fileName = `LOAN-AGREEMENT-FORM-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating Loan Agreement Form PDF:', error);
    throw new Error('Failed to generate Loan Agreement Form PDF. Please try again.');
  }
}

/**
 * Calculate repayment start date (one month after approval/disbursement)
 */
function calculateRepaymentStartDate(approvedAt: string | null): string {
  if (approvedAt) {
    const approvedDate = new Date(approvedAt);
    const startDate = new Date(approvedDate);
    startDate.setMonth(startDate.getMonth() + 1);
    return formatDate(startDate.toISOString());
  }
  // If not approved, use current date + 1 month
  const currentDate = new Date();
  const startDate = new Date(currentDate);
  startDate.setMonth(startDate.getMonth() + 1);
  return formatDate(startDate.toISOString());
}

/**
 * Generate Loan Acknowledgement Form PDF
 */
export async function generateLoanAcknowledgementFormPDF(
  application: LoanApplicationWithRelations,
  _groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'LOAN ACKNOWLEDGEMENT FORM',
      pageWidth,
      margin,
      yPosition
    );

    // Acknowledgment statement
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    const titlePrefix = getTitlePrefix(client.title, client.marital_status, client.gender) || 'Mr';
    const borrowerName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    const borrowerFullName = `${titlePrefix} ${borrowerName}`;
    
    doc.text('I Prof/Dr/Mr/Mrs/Ms.', margin, yPosition);
    if (borrowerFullName) {
      doc.text(borrowerFullName, margin + doc.getTextWidth('I Prof/Dr/Mr/Mrs/Ms.') + 2, yPosition);
    } else {
      doc.text('_________________', margin + doc.getTextWidth('I Prof/Dr/Mr/Mrs/Ms.') + 2, yPosition);
    }
    doc.text('acknowledge receipt of', margin, yPosition + 5);
    yPosition += 10;

    // Loan amount
    const loanAmount = formatCurrency(application.amount);
    doc.text('MK', margin, yPosition);
    doc.text(loanAmount, margin + doc.getTextWidth('MK') + 2, yPosition);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    doc.line(margin + doc.getTextWidth('MK') + doc.getTextWidth(loanAmount) + 4, yPosition + 1, margin + 80, yPosition + 1);
    yPosition += 8;

    // Cheque No and Account Number
    doc.text('Cheque No', margin, yPosition);
    doc.line(margin + doc.getTextWidth('Cheque No') + 2, yPosition + 1, margin + 60, yPosition + 1);
    if (application.cheque_number) {
      doc.text(application.cheque_number, margin + doc.getTextWidth('Cheque No') + 4, yPosition - 2);
    }
    doc.text('Account Number', margin + 65, yPosition);
    doc.line(margin + 65 + doc.getTextWidth('Account Number') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    if (client.bank_account_number) {
      doc.text(client.bank_account_number, margin + 65 + doc.getTextWidth('Account Number') + 4, yPosition - 2);
    }
    yPosition += 8;

    doc.text('being loan obtained from Platinum Finance Limited on the following Terms and Condition', margin, yPosition);
    yPosition += 10;

    // Loan Amount section
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Loan Amount :', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + doc.getTextWidth('Loan Amount :') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    doc.text(`MK ${loanAmount}`, margin + doc.getTextWidth('Loan Amount :') + 4, yPosition - 2);
    yPosition += 10;

    // Other Charges section
    doc.setFontSize(11);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('OTHER CHARGES', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 7;

    doc.setFontSize(9);
    // Administration fees
    doc.text('Administration fees :', margin + 5, yPosition);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 5 + doc.getTextWidth('Administration fees :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    if (application.administration_fee) {
      doc.text(`MK ${formatCurrency(application.administration_fee)}`, margin + 5 + doc.getTextWidth('Administration fees :') + 4, yPosition - 2);
    }
    yPosition += 6;

    // Processing fees
    doc.text('Processing fees :', margin + 5, yPosition);
    const processingFee = formatCurrency(application.processing_fee);
    doc.line(margin + 5 + doc.getTextWidth('Processing fees :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`MK ${processingFee}`, margin + 5 + doc.getTextWidth('Processing fees :') + 4, yPosition - 2);
    yPosition += 6;

    // CRB FEES
    doc.text('CRB FEES :', margin + 5, yPosition);
    doc.line(margin + 5 + doc.getTextWidth('CRB FEES :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    if (application.crb_fee) {
      doc.text(`MK ${formatCurrency(application.crb_fee)}`, margin + 5 + doc.getTextWidth('CRB FEES :') + 4, yPosition - 2);
    }
    yPosition += 6;

    // PSM FEES
    doc.text('PSM FEES :', margin + 5, yPosition);
    doc.line(margin + 5 + doc.getTextWidth('PSM FEES :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    if (application.psm_fee) {
      doc.text(`MK ${formatCurrency(application.psm_fee)}`, margin + 5 + doc.getTextWidth('PSM FEES :') + 4, yPosition - 2);
    }
    yPosition += 8;

    // Interests section
    doc.setFontSize(11);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('INTERESTS', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 7;

    doc.setFontSize(9);
    // Monthly Interest
    doc.text('Monthly Interest :', margin + 5, yPosition);
    const monthlyInterest = application.interest_rate.toFixed(2);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 5 + doc.getTextWidth('Monthly Interest :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`${monthlyInterest}%`, margin + 5 + doc.getTextWidth('Monthly Interest :') + 4, yPosition - 2);
    yPosition += 6;

    // Accumulative interest
    doc.text('Accumulative interest :', margin + 5, yPosition);
    const processingFeePercent = application.processing_fee > 0 
      ? ((application.processing_fee / application.amount) * 100)
      : 0;
    const accumulativeInterest = (application.interest_rate + processingFeePercent).toFixed(2);
    doc.line(margin + 5 + doc.getTextWidth('Accumulative interest :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`${accumulativeInterest}%`, margin + 5 + doc.getTextWidth('Accumulative interest :') + 4, yPosition - 2);
    yPosition += 8;

    // Payments section
    doc.setFontSize(11);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('PAYMENTS', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 7;

    doc.setFontSize(9);
    // Installments
    doc.text('Installments :', margin + 5, yPosition);
    const monthlyPayment = formatCurrency(application.monthly_payment);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.line(margin + 5 + doc.getTextWidth('Installments :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`MK ${monthlyPayment}`, margin + 5 + doc.getTextWidth('Installments :') + 4, yPosition - 2);
    yPosition += 6;

    // Repayment
    doc.text('Repayment :', margin + 5, yPosition);
    const totalRepayment = formatCurrency(application.total_amount);
    doc.line(margin + 5 + doc.getTextWidth('Repayment :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`MK ${totalRepayment}`, margin + 5 + doc.getTextWidth('Repayment :') + 4, yPosition - 2);
    yPosition += 6;

    // Start Date of Repayment
    doc.text('Start Date of Repayment :', margin + 5, yPosition);
    const startDate = calculateRepaymentStartDate(application.approved_at);
    doc.line(margin + 5 + doc.getTextWidth('Start Date of Repayment :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(startDate, margin + 5 + doc.getTextWidth('Start Date of Repayment :') + 4, yPosition - 2);
    yPosition += 6;

    // Finish Date
    doc.text('Finish Date :', margin + 5, yPosition);
    // Calculate finish date from start date + term
    const repaymentStartDateObj = application.approved_at ? new Date(application.approved_at) : new Date();
    repaymentStartDateObj.setMonth(repaymentStartDateObj.getMonth() + 1); // Start date (one month after approval)
    const finishDateObj = new Date(repaymentStartDateObj);
    finishDateObj.setMonth(finishDateObj.getMonth() + application.term);
    const calculatedFinishDate = formatDate(finishDateObj.toISOString());
    doc.line(margin + 5 + doc.getTextWidth('Finish Date :') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(calculatedFinishDate, margin + 5 + doc.getTextWidth('Finish Date :') + 4, yPosition - 2);
    yPosition += 10;

    // Notes section
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('NOTE:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 7;

    doc.setFontSize(9);
    const notes = [
      'Loan repayment starts one month from the date the loan has been disbursed.',
      'Interest is charged at reducing balance',
      'Prepayments are acceptable and no penalties are attached to it',
      'These documents are confidential and can not be shared with third parties without each parties consent'
    ];

    for (const note of notes) {
      doc.text('✓', margin + 5, yPosition);
      const noteLines = doc.splitTextToSize(note, pageWidth - margin - 15);
      doc.text(noteLines, margin + 10, yPosition);
      yPosition += noteLines.length * 5;
    }
    yPosition += 8;

    // Signatures section
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 4, pageWidth - 2 * margin, 24, 2, 2, 'F');
    const leftColX = margin + 4;
    const rightColX = pageWidth / 2 + 2;
    const row1Y = yPosition + 2;
    const row2Y = yPosition + 11;
    const signatureWidth = pageWidth / 2 - margin - 7;

    drawSignatureLine(doc, 'Received by:', leftColX, row1Y, signatureWidth);
    drawSignatureLine(doc, 'Issued by:', rightColX, row1Y, signatureWidth);

    const currentDate = formatDate(new Date().toISOString());
    drawSignatureLine(doc, 'Date:', leftColX, row2Y, signatureWidth, currentDate);
    drawSignatureLine(doc, 'Date:', rightColX, row2Y, signatureWidth, currentDate);

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Loan Acknowledgement Form',
      application.application_number
    );

    const fileName = `LOAN-ACKNOWLEDGEMENT-FORM-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating Loan Acknowledgement Form PDF:', error);
    throw new Error('Failed to generate Loan Acknowledgement Form PDF. Please try again.');
  }
}

/**
 * Generate Pledge of Surety (Assignment of Collateral) PDF
 */
export async function generatePledgeOfSuretyPDF(
  application: LoanApplicationWithRelations,
  _groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'PLEDGE OF SURETY',
      pageWidth,
      margin,
      yPosition,
      'Assignment of Collateral'
    );

    // Collateral Information
    doc.setFontSize(10);
    doc.setFont('times', 'normal');
    
    // Type of Collateral
    doc.text('Type of Collateral:', margin, yPosition);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    doc.line(margin + doc.getTextWidth('Type of Collateral:') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    if (application.collateral_type) {
      doc.text(application.collateral_type, margin + doc.getTextWidth('Type of Collateral:') + 4, yPosition - 2);
    }
    yPosition += 8;

    // Location (if land)
    doc.text('Location (if land):', margin, yPosition);
    doc.line(margin + doc.getTextWidth('Location (if land):') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    const collateralLocation = application.collateral_location || client.address;
    if (collateralLocation) {
      doc.text(collateralLocation, margin + doc.getTextWidth('Location (if land):') + 4, yPosition - 2);
    }
    yPosition += 8;

    // Loan Amount
    doc.text('Loan Amount:', margin, yPosition);
    const loanAmount = formatCurrency(application.amount);
    doc.line(margin + doc.getTextWidth('Loan Amount:') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(`MK ${loanAmount}`, margin + doc.getTextWidth('Loan Amount:') + 4, yPosition - 2);
    yPosition += 8;

    // Date of Disbursement
    doc.text('Date of Disbursement:', margin, yPosition);
    const disbursementDate = application.approved_at ? formatDate(application.approved_at) : formatDate(new Date().toISOString());
    doc.line(margin + doc.getTextWidth('Date of Disbursement:') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(disbursementDate, margin + doc.getTextWidth('Date of Disbursement:') + 4, yPosition - 2);
    yPosition += 12;

    // Conditions section
    doc.setFontSize(11);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.text('Conditions:', margin, yPosition);
    doc.setFont('times', 'normal');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    yPosition += 8;

    doc.setFontSize(TYPE_SCALE.body);
    yPosition = drawBodyParagraph(
      doc,
      '1. Platinum Finance Limited will register the collateral to show its interest and costs of registration to be borne by the client (borrower).',
      margin + 5,
      yPosition,
      pageWidth - 2 * margin - 5
    ) + 3;

    yPosition = drawBodyParagraph(
      doc,
      '2. On satisfactory servicing of the loan, Platinum Finance Limited will surrender back the collateral and all costs to be borne by the client (borrower).',
      margin + 5,
      yPosition,
      pageWidth - 2 * margin - 5
    ) + 3;

    yPosition = drawBodyParagraph(
      doc,
      '3. In event of default exceeding two months, Platinum Finance Limited will have the mandate to sell the collateral to realize its losses.',
      margin + 5,
      yPosition,
      pageWidth - 2 * margin - 5
    ) + 3;

    // Condition 4
    doc.text('4. Agreable surety value after valuation is MK', margin + 5, yPosition);
    const suretyValue = application.agreeable_surety_value || application.collateral_value;
    if (suretyValue) {
      const suretyValueFormatted = formatCurrency(suretyValue);
      doc.text(suretyValueFormatted, margin + 5 + doc.getTextWidth('4. Agreable surety value after valuation is MK') + 2, yPosition);
    } else {
      doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
      doc.line(margin + 5 + doc.getTextWidth('4. Agreable surety value after valuation is MK') + 2, yPosition + 1, margin + 5 + doc.getTextWidth('4. Agreable surety value after valuation is MK') + 40, yPosition + 1);
    }
    yPosition += 8;

    // Condition 5
    yPosition = drawBodyParagraph(
      doc,
      '5. In event of legal actions against the borrower arising due to failure to surrender the surety or in the event of default, all such costs will be borne by the client (borrower).',
      margin + 5,
      yPosition,
      pageWidth - 2 * margin - 5
    ) + 6;

    // Signatures section
    doc.setFillColor(COLORS.light.r, COLORS.light.g, COLORS.light.b);
    doc.roundedRect(margin, yPosition - 4, pageWidth - 2 * margin, 32, 2, 2, 'F');
    const borrowerName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    yPosition = drawSignatureLine(doc, 'Name of Borrower:', margin + 4, yPosition + 2, pageWidth - 2 * margin - 8, borrowerName);
    yPosition = drawSignatureLine(doc, 'Borrower Signature:', margin + 4, yPosition, pageWidth - 2 * margin - 8);
    yPosition = drawSignatureLine(doc, 'Name of Lender:', margin + 4, yPosition, pageWidth - 2 * margin - 8, 'PLATINUM FINANCE LIMITED');
    drawSignatureLine(doc, 'Lender Signature:', margin + 4, yPosition, pageWidth - 2 * margin - 8);

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Pledge Of Surety',
      application.application_number
    );

    const fileName = `PLEDGE-OF-SURETY-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating Pledge of Surety PDF:', error);
    throw new Error('Failed to generate Pledge of Surety PDF. Please try again.');
  }
}

/**
 * Generate Collateral Handover & Collection Note PDF
 */
export async function generateCollateralHandoverCollectionNotePDF(
  application: LoanApplicationWithRelations,
  _groupMembers: GroupMember[] = [],
  options?: GeneratePdfOptions
): Promise<GeneratedPdfOutput> {
  const doc = new jsPDF('p', 'mm', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  let yPosition = margin;

  const client = application.client;

  try {
    // Add logo and contact information
    yPosition = await addLogoAndContactInfo(doc, yPosition, pageWidth, margin);
    applyDocumentTypography(doc);

    yPosition = drawDocumentTitleBlock(
      doc,
      'HANDOVER & COLLECTION NOTE',
      pageWidth,
      margin,
      yPosition
    );

    // SECTION A: HANDOVER NOTE
    yPosition = drawSectionHeader(doc, 'SECTION A: HANDOVER NOTE', margin, yPosition, pageWidth - 2 * margin);

    // Item Details subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    doc.text('Item Details', margin, yPosition);
    yPosition += 6;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    
    // Device / Equipment Name
    doc.text('Device / Equipment Name:', margin, yPosition);
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.4);
    doc.line(margin + doc.getTextWidth('Device / Equipment Name:') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 6;

    // Model / Specification
    doc.text('Model / Specification:', margin, yPosition);
    doc.line(margin + doc.getTextWidth('Model / Specification:') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 6;

    // Serial Number / Asset ID
    doc.text('Serial Number / Asset ID:', margin, yPosition);
    doc.line(margin + doc.getTextWidth('Serial Number / Asset ID:') + 2, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 6;

    // Accessories Issued
    doc.text('Accessories Issued:', margin, yPosition);
    const checkboxSize = 3;
    const checkboxY = yPosition - 2;
    doc.rect(margin + doc.getTextWidth('Accessories Issued:') + 5, checkboxY, checkboxSize, checkboxSize, 'S');
    doc.text('Charger', margin + doc.getTextWidth('Accessories Issued:') + 10, yPosition);
    
    doc.rect(margin + doc.getTextWidth('Accessories Issued:') + 25, checkboxY, checkboxSize, checkboxSize, 'S');
    doc.text('Bag', margin + doc.getTextWidth('Accessories Issued:') + 30, yPosition);
    
    doc.rect(margin + doc.getTextWidth('Accessories Issued:') + 40, checkboxY, checkboxSize, checkboxSize, 'S');
    doc.text('Mouse', margin + doc.getTextWidth('Accessories Issued:') + 45, yPosition);
    
    doc.rect(margin + doc.getTextWidth('Accessories Issued:') + 60, checkboxY, checkboxSize, checkboxSize, 'S');
    doc.text('Other:', margin + doc.getTextWidth('Accessories Issued:') + 65, yPosition);
    doc.line(margin + doc.getTextWidth('Accessories Issued:') + 75, yPosition + 1, pageWidth - margin, yPosition + 1);
    yPosition += 10;

    // Handover Confirmation subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Handover Confirmation', margin, yPosition);
    yPosition += 6;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('I confirm that the above-mentioned item(s) have been handed over to me in good working condition.', margin, yPosition);
    yPosition += 8;

    const clientName = `${client.first_name || ''} ${client.last_name || ''}`.trim();
    const handoverDate = formatDate(new Date().toISOString());
    const handoverSignatureWidth = pageWidth - 2 * margin - 8;
    yPosition = drawSignatureLine(doc, 'Name:', margin + 4, yPosition, handoverSignatureWidth, clientName);
    yPosition = drawSignatureLine(doc, 'Designation / Department:', margin + 4, yPosition, handoverSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Signature:', margin + 4, yPosition, handoverSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Date:', margin + 4, yPosition, handoverSignatureWidth, handoverDate);
    yPosition += 1;

    // Remarks
    doc.text('Remarks (if any):', margin, yPosition);
    yPosition += 4;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.rect(margin, yPosition, pageWidth - 2 * margin, 15, 'S');
    yPosition += 18;

    // Check if we need a new page
    if (yPosition > pageHeight - 50) {
      doc.addPage();
      yPosition = margin;
    }

    // SECTION B: COLLECTION NOTE
    yPosition = drawSectionHeader(doc, 'SECTION B: COLLECTION NOTE', margin, yPosition, pageWidth - 2 * margin);

    // Item Return Confirmation subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.setTextColor(COLORS.text.r, COLORS.text.g, COLORS.text.b);
    doc.text('Item Return Confirmation', margin, yPosition);
    yPosition += 6;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    doc.text('I confirm that the above-mentioned item(s) have been returned to the organization.', margin, yPosition);
    yPosition += 8;

    const collectionSignatureWidth = pageWidth - 2 * margin - 8;
    yPosition = drawSignatureLine(doc, 'Name:', margin + 4, yPosition, collectionSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Designation / Department:', margin + 4, yPosition, collectionSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Date:', margin + 4, yPosition, collectionSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Signature:', margin + 4, yPosition, collectionSignatureWidth) + 1;

    // Condition of Item Upon Return subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Condition of Item Upon Return', margin, yPosition);
    yPosition += 6;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const conditionY = yPosition - 2;
    doc.rect(margin, conditionY, checkboxSize, checkboxSize, 'S');
    doc.text('Excellent', margin + 5, yPosition);
    
    doc.rect(margin + 25, conditionY, checkboxSize, checkboxSize, 'S');
    doc.text('Good', margin + 30, yPosition);
    
    doc.rect(margin + 50, conditionY, checkboxSize, checkboxSize, 'S');
    doc.text('Fair', margin + 55, yPosition);
    
    doc.rect(margin + 75, conditionY, checkboxSize, checkboxSize, 'S');
    doc.text('Damaged', margin + 80, yPosition);
    yPosition += 8;

    // Remarks (if damaged or incomplete)
    doc.text('Remarks (if damaged or incomplete):', margin, yPosition);
    yPosition += 4;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.rect(margin, yPosition, pageWidth - 2 * margin, 15, 'S');
    yPosition += 18;

    // Check if we need a new page
    if (yPosition > pageHeight - 60) {
      doc.addPage();
      yPosition = margin;
    }

    // Authorized By subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Authorized By', margin, yPosition);
    yPosition += 6;

    const authorizedSignatureWidth = pageWidth - 2 * margin - 8;
    yPosition = drawSignatureLine(doc, 'Name:', margin + 4, yPosition, authorizedSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Designation:', margin + 4, yPosition, authorizedSignatureWidth);
    yPosition = drawSignatureLine(doc, 'Signature:', margin + 4, yPosition, authorizedSignatureWidth);
    const authDate = formatDate(new Date().toISOString());
    yPosition = drawSignatureLine(doc, 'Date:', margin + 4, yPosition, authorizedSignatureWidth, authDate) + 2;

    // Organization / Department Stamp
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Organization / Department Stamp', margin, yPosition);
    yPosition += 6;

    // Draw stamp box
    const stampSize = 40;
    const stampX = (pageWidth - stampSize) / 2;
    doc.setDrawColor(COLORS.primary.r, COLORS.primary.g, COLORS.primary.b);
    doc.setLineWidth(0.5);
    doc.rect(stampX, yPosition, stampSize, stampSize, 'S');
    
    // Add text inside stamp box
    doc.setFontSize(8);
    doc.setFont('times', 'bold');
    doc.text('OFFICIAL STAMP', pageWidth / 2, yPosition + stampSize / 2, { align: 'center' });
    yPosition += stampSize + 8;

    // Document Reference subsection
    doc.setFontSize(10);
    doc.setFont('times', 'bold');
    doc.text('Document Reference', margin, yPosition);
    yPosition += 6;

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    
    // Reference No
    doc.text('Reference No:', margin, yPosition);
    doc.line(margin + doc.getTextWidth('Reference No:') + 2, yPosition + 1, margin + 80, yPosition + 1);
    if (application.application_number) {
      doc.text(application.application_number, margin + doc.getTextWidth('Reference No:') + 4, yPosition - 2);
    }
    yPosition += 6;

    // Date Issued
    doc.text('Date Issued:', margin, yPosition);
    const issuedDate = formatDate(new Date().toISOString());
    doc.line(margin + doc.getTextWidth('Date Issued:') + 2, yPosition + 1, margin + 80, yPosition + 1);
    doc.text(issuedDate, margin + doc.getTextWidth('Date Issued:') + 4, yPosition - 2);

    addProfessionalPageDecorations(
      doc,
      pageWidth,
      pageHeight,
      margin,
      'Collateral Handover & Collection Note',
      application.application_number
    );

    const fileName = `COLLATERAL-HANDOVER-COLLECTION-NOTE-${application.application_number}.pdf`;
    return finalizePdfOutput(doc, fileName, options);
  } catch (error) {
    console.error('Error generating Collateral Handover & Collection Note PDF:', error);
    throw new Error('Failed to generate Collateral Handover & Collection Note PDF. Please try again.');
  }
}
