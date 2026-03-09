import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PageLoader } from '@/components/ui/PageLoader';
import { toast } from '@/lib/toast';
import { fetchDocumentById, getDocumentUrl, type Document } from '@/lib/documents';

function getFileExtension(fileName: string | null | undefined): string {
  const raw = String(fileName || '').trim();
  if (!raw.includes('.')) return '';
  return raw.split('.').pop()?.toLowerCase() || '';
}

function isImage(document: Document): boolean {
  return String(document.mime_type || '').startsWith('image/');
}

function isPdf(document: Document): boolean {
  return String(document.mime_type || '').toLowerCase() === 'application/pdf'
    || getFileExtension(document.file_name) === 'pdf';
}

function isDocx(document: Document): boolean {
  const mime = String(document.mime_type || '').toLowerCase();
  const ext = getFileExtension(document.file_name);
  return (
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    || ext === 'docx'
  );
}

export default function DocumentViewer() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [document, setDocument] = useState<Document | null>(null);
  const [documentUrl, setDocumentUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      if (!id) {
        navigate(-1);
        return;
      }

      setLoading(true);
      try {
        const { data, error } = await fetchDocumentById(id);
        if (error || !data) {
          toast.error(error?.message || 'Document not found');
          navigate(-1);
          return;
        }

        const url = await getDocumentUrl(data.file_path);
        if (!url) {
          toast.error('Failed to load document URL');
          navigate(-1);
          return;
        }

        setDocument(data);
        setDocumentUrl(url);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [id, navigate]);

  const officeEmbedUrl = useMemo(() => {
    if (!document || !documentUrl || !isDocx(document)) return null;
    return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(documentUrl)}`;
  }, [document, documentUrl]);

  if (loading) return <PageLoader />;

  if (!document || !documentUrl) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Document could not be loaded.</p>
          <Button variant="outline" className="mt-4" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Button variant="outline" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back
        </Button>
        <Button variant="outline" onClick={() => window.open(documentUrl, '_blank', 'noopener,noreferrer')}>
          <ExternalLink className="h-4 w-4 mr-2" />
          Open In New Tab
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="truncate">{document.name || document.file_name}</CardTitle>
          <CardDescription>
            {document.document_type.replace(/_/g, ' ')} • {document.file_name}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-[72vh] w-full overflow-hidden rounded-md border bg-muted/20">
            {isImage(document) && (
              <img
                src={documentUrl}
                alt={document.name || document.file_name}
                className="h-full w-full object-contain"
              />
            )}

            {isPdf(document) && (
              <iframe
                title={document.name || document.file_name}
                src={documentUrl}
                className="h-full w-full border-0"
              />
            )}

            {isDocx(document) && officeEmbedUrl && (
              <iframe
                title={document.name || document.file_name}
                src={officeEmbedUrl}
                className="h-full w-full border-0"
              />
            )}

            {!isImage(document) && !isPdf(document) && !isDocx(document) && (
              <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-muted-foreground">
                <FileText className="h-10 w-10" />
                <p className="text-sm">Preview is not available for this file type.</p>
                <Button variant="outline" onClick={() => window.open(documentUrl, '_blank', 'noopener,noreferrer')}>
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Open File
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
