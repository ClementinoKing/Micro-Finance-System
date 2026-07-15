import { APP_MAIN_DOMAIN } from './appDomain.ts';

export type EmailInfoRow = {
  label: string;
  value: string;
};

export type RenderEmailTemplateOptions = {
  subject: string;
  title: string;
  bodyHtml: string;
  primaryCtaUrl?: string;
  primaryCtaText?: string;
  secondaryHelpText?: string;
  token?: string;
  tokenHelperText?: string;
  infoRows?: EmailInfoRow[];
};

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderBodyFromLines(lines: string[]): string {
  return lines
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('\n');
}

export function renderInfoBox(rows: EmailInfoRow[]): string {
  if (!rows.length) return '';
  const rowHtml = rows
    .map((row) => `<strong>${escapeHtml(row.label)}:</strong> ${escapeHtml(row.value)}`)
    .join('<br>');
  return `<div class="info-box">${rowHtml}</div>`;
}

export function renderMicroFinanceEmailTemplate(options: RenderEmailTemplateOptions): string {
  const logoUrl =
    Deno.env.get('MICRO_FINANCE_LOGO_URL')?.trim() ||
    `${APP_MAIN_DOMAIN}/img/micro-finance-system-logo.png`;
  const primaryCtaHtml =
    options.primaryCtaUrl && options.primaryCtaText
      ? `<a class="button" href="${escapeHtml(options.primaryCtaUrl)}">${escapeHtml(options.primaryCtaText)}</a>`
      : '';

  const secondaryHelpHtml =
    options.primaryCtaUrl && options.primaryCtaText
      ? `
        <p class="helper">${escapeHtml(options.secondaryHelpText || 'If the button does not work, copy and paste this link into your browser:')}</p>
        <div class="linkbox">
          <a href="${escapeHtml(options.primaryCtaUrl)}">${escapeHtml(options.primaryCtaUrl)}</a>
        </div>
      `
      : '';

  const tokenBlockHtml = options.token
    ? `
      <div class="code-box">${escapeHtml(options.token)}</div>
      <p class="helper">${escapeHtml(options.tokenHelperText || 'Enter this code in the system to continue.')}</p>
    `
    : '';

  const infoBoxHtml = options.infoRows?.length ? renderInfoBox(options.infoRows) : '';

  return `
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(options.subject)}</title>
<style>
  body {
    margin:0;
    padding:0;
    background:#f4f6f9;
    font-family: Arial, Helvetica, sans-serif;
  }

  .container{
    max-width:600px;
    margin:40px auto;
    background:#ffffff;
    border-radius:10px;
    overflow:hidden;
    box-shadow:0 4px 20px rgba(0,0,0,0.08);
  }

  .header{
    background:#294c91;
    padding:15px;
    text-align:center;
  }

  .header img{
    height:70px;
  }

  .content{
    padding:40px 30px;
    text-align:center;
  }

  h2{
    margin-top:0;
    color:#111827;
    font-size:22px;
  }

  p{
    color:#4b5563;
    line-height:1.6;
    font-size:14px;
    margin: 0 0 14px 0;
  }

  .button{
    display:inline-block;
    margin-top:18px;
    padding:14px 30px;
    background:#294c91;
    color:#ffffff !important;
    text-decoration:none;
    border-radius:8px;
    font-weight:700;
    letter-spacing:0.2px;
  }

  .helper{
    margin-top:26px;
    font-size:13px;
    color:#6b7280;
  }

  .linkbox{
    margin-top:14px;
    padding:12px;
    background:#f3f6fb;
    border-radius:8px;
    font-size:13px;
    color:#374151;
    word-break: break-all;
    border: 1px solid #e6ecf7;
  }

  .info-box{
    margin:18px 0 0 0;
    padding:12px;
    background:#f3f6fb;
    border-radius:8px;
    font-size:14px;
    color:#374151;
    border: 1px solid #e6ecf7;
    text-align:left;
  }

  .code-box{
    margin:22px auto 10px auto;
    padding:18px;
    background:#f3f6fb;
    border-radius:10px;
    font-size:28px;
    letter-spacing:4px;
    font-weight:800;
    color:#294c91;
    width:240px;
    border: 1px solid #e6ecf7;
  }

  .footer{
    padding:20px;
    text-align:center;
    font-size:13px;
    color:#9ca3af;
    background:#f9fafb;
  }
</style>
</head>

<body>

<div class="container">
  <div class="header">
    <img
      src="${escapeHtml(logoUrl)}"
      alt="Micro-Finance System"
    >
  </div>

  <div class="content">
    <h2>${escapeHtml(options.title)}</h2>
    ${options.bodyHtml}
    ${primaryCtaHtml}
    ${secondaryHelpHtml}
    ${tokenBlockHtml}
    ${infoBoxHtml}
  </div>

  <div class="footer">
    © 2026 Micro-Finance System<br>
    Microfinance Core Banking &amp; Loan Management System
  </div>
</div>

</body>
</html>
`.trim();
}
