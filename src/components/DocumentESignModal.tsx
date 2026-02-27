import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { DocumentSignature } from '@/lib/documentSignatures';
import { lockBodyScroll, unlockBodyScroll } from '@/lib/scrollLock';

export interface DocumentESignModalProps {
  isOpen: boolean;
  mode: 'new' | 'confirm-existing';
  documentName: string;
  existingSignature?: DocumentSignature | null;
  defaultClientFullName?: string;
  defaultClientIdNumber?: string | null;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirmExisting: () => Promise<void> | void;
  onSubmitSignature: (input: {
    clientFullName: string;
    clientIdNumber?: string | null;
    signatureDataUrl: string;
  }) => Promise<void> | void;
}

function formatSignedAt(dateString: string): string {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) {
    return dateString;
  }
  return date.toLocaleString();
}

export function DocumentESignModal({
  isOpen,
  mode,
  documentName,
  existingSignature,
  defaultClientFullName = '',
  defaultClientIdNumber = '',
  isSubmitting = false,
  onClose,
  onConfirmExisting,
  onSubmitSignature,
}: DocumentESignModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [showDrawForm, setShowDrawForm] = useState(mode === 'new');
  const [clientFullName, setClientFullName] = useState('');
  const [clientIdNumber, setClientIdNumber] = useState('');
  const [hasSignatureStroke, setHasSignatureStroke] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const defaultsFromExisting = mode === 'confirm-existing' && existingSignature;
    const normalizedDefaultName = defaultClientFullName.trim().replace(/\s+/g, ' ');
    const normalizedDefaultId = defaultClientIdNumber?.trim() ?? '';
    setShowDrawForm(mode === 'new');
    setClientFullName(defaultsFromExisting ? existingSignature.client_full_name : normalizedDefaultName);
    setClientIdNumber(defaultsFromExisting ? existingSignature.client_id_number ?? '' : normalizedDefaultId);
    setHasSignatureStroke(false);
    setValidationError(null);

    window.setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      const context = canvas.getContext('2d');
      if (!context) {
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.strokeStyle = '#111827';
    }, 0);
  }, [isOpen, mode, existingSignature, defaultClientFullName, defaultClientIdNumber]);

  const modalTitle = useMemo(() => {
    if (mode === 'confirm-existing' && !showDrawForm) {
      return 'Confirm Signature for Download';
    }
    return 'Capture Client E-Signature';
  }, [mode, showDrawForm]);

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    const point = getCanvasPoint(event);
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    setHasSignatureStroke(true);
    setValidationError(null);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    const point = getCanvasPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const stopDrawing = () => {
    drawingRef.current = false;
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext('2d');
    if (!context) {
      return;
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    setHasSignatureStroke(false);
  };

  const handleConfirmExisting = async () => {
    try {
      await onConfirmExisting();
    } catch {
      // Parent handles errors.
    }
  };

  const handleSubmit = async () => {
    const normalizedName = clientFullName.trim().replace(/\s+/g, ' ');

    if (!normalizedName) {
      setValidationError('Client full name is required.');
      return;
    }

    if (!hasSignatureStroke) {
      setValidationError('Please draw the client signature before continuing.');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      setValidationError('Signature canvas is unavailable.');
      return;
    }

    try {
      await onSubmitSignature({
        clientFullName: normalizedName,
        clientIdNumber: clientIdNumber.trim() || null,
        signatureDataUrl: canvas.toDataURL('image/png'),
      });
    } catch {
      // Parent handles errors.
    }
  };

  if (!isOpen) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-2 sm:items-center sm:p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      <Card className="relative z-50 w-[calc(100vw-1rem)] max-w-2xl max-h-[95dvh] overflow-hidden shadow-lg sm:max-h-[90vh]">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>{modalTitle}</CardTitle>
              <CardDescription>
                Document: <span className="font-medium text-foreground">{documentName}</span>
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8"
              disabled={isSubmitting}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 overflow-y-auto">
          {mode === 'confirm-existing' && !showDrawForm && existingSignature ? (
            <div className="space-y-4">
              <div className="rounded-md border border-border/70 bg-muted/20 p-4 text-sm">
                <p><span className="font-medium">Client:</span> {existingSignature.client_full_name}</p>
                {existingSignature.client_id_number ? (
                  <p><span className="font-medium">Client ID:</span> {existingSignature.client_id_number}</p>
                ) : null}
                <p><span className="font-medium">Signed at:</span> {formatSignedAt(existingSignature.signed_at)}</p>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowDrawForm(true)}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  Replace signature
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmExisting}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  {isSubmitting ? 'Processing...' : 'Proceed with signed download'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="client-full-name" className="text-sm font-medium">Client full name</label>
                  <Input
                    id="client-full-name"
                    value={clientFullName}
                    onChange={(event) => setClientFullName(event.target.value)}
                    placeholder="Enter full legal name"
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="client-id-number" className="text-sm font-medium">Client ID number (optional)</label>
                  <Input
                    id="client-id-number"
                    value={clientIdNumber}
                    onChange={(event) => setClientIdNumber(event.target.value)}
                    placeholder="National ID / Passport"
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">Client signature</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleClearSignature}
                    disabled={isSubmitting}
                  >
                    Clear signature
                  </Button>
                </div>
                <canvas
                  ref={canvasRef}
                  width={780}
                  height={220}
                  className="w-full rounded-md border bg-white touch-none"
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={stopDrawing}
                  onPointerLeave={stopDrawing}
                />
                <p className="text-xs text-muted-foreground">
                  The client must draw their signature before download can continue.
                </p>
              </div>

              {validationError ? (
                <p className="text-sm text-destructive">{validationError}</p>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1"
                >
                  Cancel
                </Button>
                {mode === 'confirm-existing' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowDrawForm(false)}
                    disabled={isSubmitting}
                    className="flex-1"
                  >
                    Back to existing signature
                  </Button>
                ) : null}
                <Button type="button" onClick={handleSubmit} disabled={isSubmitting} className="flex-1">
                  {isSubmitting ? 'Saving signature...' : 'Save signature and download'}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>,
    document.body
  );
}
