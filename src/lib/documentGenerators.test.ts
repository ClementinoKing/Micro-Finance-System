import { describe, expect, it, vi } from 'vitest';

const { toFileMock, writeExcelFileMock } = vi.hoisted(() => ({
  toFileMock: vi.fn().mockResolvedValue(undefined),
  writeExcelFileMock: vi.fn(() => ({ toFile: toFileMock })),
}));

vi.mock('write-excel-file/browser', () => ({
  default: writeExcelFileMock,
}));

import { generateExcel } from './documentGenerators';

describe('generateExcel', () => {
  it('creates report sheets with safe names and column widths', async () => {
    await generateExcel(
      {
        title: 'Portfolio',
        dateRange: { from: '2026-01-01', to: '2026-01-31' },
        summary: { total_loans: 2 },
        tables: [
          {
            title: 'Loans/Report',
            headers: ['Client', 'Amount'],
            rows: [['Alice', 1250]],
          },
          {
            title: 'Loans/Report',
            headers: ['Client', 'Amount'],
            rows: [['Bob', 950]],
          },
        ],
      },
      'portfolio.xlsx'
    );

    expect(writeExcelFileMock).toHaveBeenCalledOnce();
    expect(toFileMock).toHaveBeenCalledWith('portfolio.xlsx');
    expect(writeExcelFileMock).toHaveBeenCalledWith([
      {
        data: [
          ['Metric', 'Value'],
          ['Total Loans', 2],
        ],
        sheet: 'Summary',
        columns: [{ width: 13 }, { width: 10 }],
      },
      {
        data: [
          ['Client', 'Amount'],
          ['Alice', 1250],
        ],
        sheet: 'Loans_Report',
        columns: [{ width: 10 }, { width: 10 }],
      },
      {
        data: [
          ['Client', 'Amount'],
          ['Bob', 950],
        ],
        sheet: 'Loans_Report (2)',
        columns: [{ width: 10 }, { width: 10 }],
      },
    ]);
  });
});
