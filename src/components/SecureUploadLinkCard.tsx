import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Copy } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from '@/lib/toast';

interface SecureUploadLinkCardProps {
  url: string;
  expiresAt?: string | null;
  title?: string;
}

export function SecureUploadLinkCard({
  url,
  expiresAt,
  title = 'Secure upload link (one-time, 5 min)',
}: SecureUploadLinkCardProps) {
  return (
    <div className="mt-3 rounded-md border bg-muted/30 p-3">
      <p className="text-xs font-medium mb-2">{title}</p>
      <div className="mb-2 flex justify-center rounded-md border bg-white p-3">
        <QRCodeSVG value={url} size={180} includeMargin />
      </div>
      <div className="flex items-center gap-2">
        <Input value={url} readOnly className="h-8 text-xs" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            toast.success('Link copied');
          }}
        >
          <Copy className="h-3.5 w-3.5" />
        </Button>
      </div>
      {expiresAt && (
        <p className="text-[11px] text-muted-foreground mt-1">
          Expires at {new Date(expiresAt).toLocaleTimeString()}
        </p>
      )}
    </div>
  );
}
