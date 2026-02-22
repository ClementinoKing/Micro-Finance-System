import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { uploadViaSecureLink } from '@/lib/documents';
import { Upload, Loader2, CircleCheck, TriangleAlert } from 'lucide-react';

type UploadState = 'idle' | 'success' | 'error';

export default function SecureUpload() {
  const { token = '' } = useParams();
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [state, setState] = useState<UploadState>('idle');
  const [message, setMessage] = useState('');

  const isValidToken = useMemo(() => token.trim().length > 10, [token]);

  const handleUpload = async () => {
    if (!file || !isValidToken) return;
    setIsUploading(true);
    setState('idle');
    setMessage('');
    try {
      const { error } = await uploadViaSecureLink(token, file);
      if (error) {
        throw new Error(error.message || 'Upload failed');
      }
      setState('success');
      setMessage('Upload successful. This link is now consumed.');
      setFile(null);
    } catch (error: any) {
      setState('error');
      setMessage(error?.message || 'Upload failed. Link may be expired or already used.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>Secure Document Upload</CardTitle>
          <CardDescription>Upload one image or PDF using your one-time secure link.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isValidToken && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              Invalid upload link.
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium">File</label>
            <Input
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              disabled={!isValidToken || isUploading}
            />
            <p className="text-xs text-muted-foreground">Allowed: images and PDF. Max 10MB. Images are auto-compressed.</p>
          </div>

          {state === 'success' && (
            <div className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-start gap-2">
              <CircleCheck className="h-4 w-4 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          {state === 'error' && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 flex items-start gap-2">
              <TriangleAlert className="h-4 w-4 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          <Button
            onClick={() => void handleUpload()}
            disabled={!file || !isValidToken || isUploading || state === 'success'}
            className="w-full"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 mr-2" />
                Upload
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
