import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Upload, FileSpreadsheet, CircleCheck, AlertTriangle, Database, Clock3 } from 'lucide-react';

type ImportMode = 'ongoing' | 'old';

const REQUIRED_COLUMNS: Record<ImportMode, string[]> = {
  ongoing: [
    'loan_number',
    'client_id',
    'principal_amount',
    'interest_rate',
    'disbursement_date',
    'next_due_date',
    'outstanding_balance',
    'status',
  ],
  old: [
    'loan_number',
    'client_id',
    'principal_amount',
    'disbursement_date',
    'closed_date',
    'total_paid',
    'final_status',
  ],
};

export default function ImportLoans() {
  const [importMode, setImportMode] = useState<ImportMode>('ongoing');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [headers, setHeaders] = useState<string[]>([]);

  const requiredColumns = useMemo(() => REQUIRED_COLUMNS[importMode], [importMode]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreviewRows([]);
    setHeaders([]);

    if (!file) return;

    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6);

    if (lines.length === 0) return;

    const parsed = lines.map((line) => line.split(',').map((cell) => cell.trim()));
    setHeaders(parsed[0] ?? []);
    setPreviewRows(parsed.slice(1));
  };

  const matchedColumns = useMemo(
    () => requiredColumns.filter((column) => headers.includes(column)),
    [requiredColumns, headers]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Import Loans</h1>
        <p className="text-sm text-muted-foreground md:text-base">
          Import ongoing and old loans using CSV. This page is UI-only for now.
        </p>
      </div>

      <Card className="border-primary/20">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" />
            CSV Import Setup
          </CardTitle>
          <CardDescription>
            Select import type and upload a CSV file. Backend posting and schedule creation will be added next.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="import-mode">Loan Import Type</Label>
              <Select
                value={importMode}
                onValueChange={(value) => setImportMode(value as ImportMode)}
              >
                <SelectTrigger id="import-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ongoing">Ongoing Loans</SelectItem>
                  <SelectItem value="old">Old/Closed Loans</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="loan-csv-file">CSV File</Label>
              <Input
                id="loan-csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="bg-muted/30">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Import Type</p>
                <p className="mt-1 font-semibold">{importMode === 'ongoing' ? 'Ongoing Loans' : 'Old/Closed Loans'}</p>
              </CardContent>
            </Card>
            <Card className="bg-muted/30">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Selected File</p>
                <p className="mt-1 truncate font-semibold">{selectedFile?.name || 'No file selected'}</p>
              </CardContent>
            </Card>
            <Card className="bg-muted/30">
              <CardContent className="p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Column Match</p>
                <p className="mt-1 font-semibold">{matchedColumns.length}/{requiredColumns.length} required columns</p>
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              CSV Preview
            </CardTitle>
            <CardDescription>First 5 data rows from the uploaded file</CardDescription>
          </CardHeader>
          <CardContent>
            {!selectedFile ? (
              <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                Upload a CSV file to preview columns and records.
              </div>
            ) : (
              <div className="overflow-x-auto touch-pan-x rounded-lg border [-webkit-overflow-scrolling:touch]">
                <table className="min-w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      {(headers.length > 0 ? headers : ['No headers detected']).map((header, index) => (
                        <th key={`${header}-${index}`} className="whitespace-nowrap px-3 py-2 text-left font-medium">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.length === 0 ? (
                      <tr>
                        <td className="px-3 py-4 text-muted-foreground" colSpan={Math.max(headers.length, 1)}>
                          No data rows detected.
                        </td>
                      </tr>
                    ) : (
                      previewRows.map((row, rowIndex) => (
                        <tr key={`row-${rowIndex}`} className="border-t">
                          {row.map((cell, cellIndex) => (
                            <td key={`cell-${rowIndex}-${cellIndex}`} className="whitespace-nowrap px-3 py-2">
                              {cell || '-'}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Template Requirements</CardTitle>
            <CardDescription>Required CSV columns for {importMode === 'ongoing' ? 'ongoing' : 'old'} loans</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {requiredColumns.map((column) => {
                const matched = matchedColumns.includes(column);
                return (
                  <Badge key={column} variant={matched ? 'default' : 'outline'} className="capitalize">
                    {column}
                  </Badge>
                );
              })}
            </div>

            <Separator />

            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 text-emerald-600" />
                <p>Use one CSV per import type: ongoing loans or old/closed loans.</p>
              </div>
              <div className="flex items-start gap-2">
                <Database className="mt-0.5 h-4 w-4 text-primary" />
                <p>Next backend phase will validate rows, create loans, and trigger repayment schedules.</p>
              </div>
              <div className="flex items-start gap-2">
                <Clock3 className="mt-0.5 h-4 w-4 text-amber-600" />
                <p>Paid schedule rows in CSV will later map to paid installments in repayments.</p>
              </div>
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-orange-600" />
                <p>For now, the import button is intentionally disabled (UI-only stage).</p>
              </div>
            </div>

            <Button className="w-full" disabled>
              Import Loans (Coming Soon)
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
