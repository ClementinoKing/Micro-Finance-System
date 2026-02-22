import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DocumentESignModal } from '@/components/DocumentESignModal';

const canvasContextMock = {
  fillStyle: '#fff',
  fillRect: vi.fn(),
  lineWidth: 2,
  lineCap: 'round',
  strokeStyle: '#111827',
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  stroke: vi.fn(),
};

describe('DocumentESignModal', () => {
  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(canvasContextMock as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,ZmFrZQ==');

    Object.defineProperty(HTMLCanvasElement.prototype, 'setPointerCapture', {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
  });

  it('blocks submit without required name and signature in new mode', async () => {
    const onSubmitSignature = vi.fn();

    render(
      <DocumentESignModal
        isOpen
        mode="new"
        documentName="Loan Agreement"
        existingSignature={null}
        onClose={vi.fn()}
        onConfirmExisting={vi.fn()}
        onSubmitSignature={onSubmitSignature}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /save signature and download/i }));
    expect(await screen.findByText(/client full name is required/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/client full name/i), { target: { value: 'Jane Doe' } });
    fireEvent.click(screen.getByRole('button', { name: /save signature and download/i }));

    expect(await screen.findByText(/please draw the client signature/i)).toBeInTheDocument();
    expect(onSubmitSignature).not.toHaveBeenCalled();
  });

  it('clear signature resets drawing requirement', async () => {
    const onSubmitSignature = vi.fn();

    render(
      <DocumentESignModal
        isOpen
        mode="new"
        documentName="Facility Offer Letter"
        existingSignature={null}
        onClose={vi.fn()}
        onConfirmExisting={vi.fn()}
        onSubmitSignature={onSubmitSignature}
      />
    );

    fireEvent.change(screen.getByLabelText(/client full name/i), { target: { value: 'Jane Doe' } });

    const instructions = screen.getAllByText(/the client must draw their signature/i)[0];
    const canvas = instructions.previousElementSibling as HTMLCanvasElement;
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 10, clientY: 10 });

    fireEvent.click(screen.getByRole('button', { name: /clear signature/i }));
    fireEvent.click(screen.getByRole('button', { name: /save signature and download/i }));

    expect(await screen.findByText(/please draw the client signature/i)).toBeInTheDocument();
    expect(onSubmitSignature).not.toHaveBeenCalled();
  });

  it('confirm-existing mode proceeds without redraw', async () => {
    const onConfirmExisting = vi.fn().mockResolvedValue(undefined);

    render(
      <DocumentESignModal
        isOpen
        mode="confirm-existing"
        documentName="Loan Application"
        existingSignature={{
          id: 'sig-1',
          document_id: 'doc-1',
          client_full_name: 'Jane Doe',
          client_id_number: 'AB-123',
          signature_data_url: 'data:image/png;base64,ZmFrZQ==',
          signature_hash: 'hash',
          captured_by_user_id: 'user-1',
          signed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
        }}
        onClose={vi.fn()}
        onConfirmExisting={onConfirmExisting}
        onSubmitSignature={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /proceed with signed download/i }));

    await waitFor(() => {
      expect(onConfirmExisting).toHaveBeenCalledOnce();
    });
  });

  it('replace signature switches to draw form and requires drawing', async () => {
    render(
      <DocumentESignModal
        isOpen
        mode="confirm-existing"
        documentName="Loan Application"
        existingSignature={{
          id: 'sig-2',
          document_id: 'doc-2',
          client_full_name: 'John Doe',
          client_id_number: null,
          signature_data_url: 'data:image/png;base64,ZmFrZQ==',
          signature_hash: 'hash',
          captured_by_user_id: 'user-2',
          signed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          deleted_at: null,
        }}
        onClose={vi.fn()}
        onConfirmExisting={vi.fn()}
        onSubmitSignature={vi.fn()}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: /replace signature/i })[0]);

    expect(screen.getByLabelText(/client full name/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save signature and download/i }));

    expect(await screen.findByText(/please draw the client signature/i)).toBeInTheDocument();
  });
});
