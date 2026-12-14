import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Upload } from 'lucide-react';

interface SignaturePadProps {
  value: string;
  onChange: (dataUrl: string) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ value, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [tab, setTab] = useState<'upload' | 'draw'>('upload');
  const [uploadError, setUploadError] = useState('');

  // Initialize crisp canvas with white/transparent backing
  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(rect.width || 420, 320);
    const height = 140;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.4;
    }
  };

  useEffect(() => {
    if (tab === 'draw') {
      initCanvas();
    }
  }, [tab]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCoords(e);
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current || !lastPointRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const pt = getCoords(e);
    const prev = lastPointRef.current;
    const midX = (prev.x + pt.x) / 2;
    const midY = (prev.y + pt.y) / 2;

    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clearPad = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      setUploadError('Please upload a PNG or JPG image.');
      return;
    }
    if (file.size > 1_200_000) {
      setUploadError('Signature image must be smaller than 1.2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxW = 480;
        const maxH = 160;
        const scale = Math.min(1, maxW / Math.max(img.width, 1), maxH / Math.max(img.height, 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;
        const ctx = offscreen.getContext('2d');
        if (!ctx) {
          onChange(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        onChange(offscreen.toDataURL('image/png'));
      };
      img.onerror = () => onChange(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${tab === 'upload' ? 'bg-white text-[#2563EB] shadow-xs' : 'text-[#475569]'
              }`}
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload PNG / JPG</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('draw')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${tab === 'draw' ? 'bg-white text-[#2563EB] shadow-xs' : 'text-[#475569]'
              }`}
          >
            <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Draw Signature</span>
          </button>
        </div>

        <button
          type="button"
          onClick={clearPad}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-red-600 cursor-pointer"
        >
          <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Clear Signature</span>
        </button>
      </div>

      {tab === 'draw' ? (
        <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-2">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label="Signature drawing pad"
            className="w-full h-[140px] rounded bg-[#F8FAFC] cursor-crosshair touch-none"
          />
          <p className="mt-1.5 text-[11px] text-[#64748B]">
            Sign inside the box using mouse, trackpad, or touch. Captured automatically.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4">
          <label
            htmlFor="sig-file-upload"
            className="block text-xs font-medium text-[#0F172A] mb-2"
          >
            Select Signature Image (300×80 px PNG or JPG, transparent background recommended)
          </label>
          <input
            id="sig-file-upload"
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleFileUpload}
            className="block w-full text-base md:text-xs text-[#475569] file:mr-3 file:rounded-md file:border file:border-[#CBD5E1] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#0F172A] hover:file:bg-slate-50"
          />
          {uploadError && <p className="mt-2 text-xs text-red-600">{uploadError}</p>}
        </div>
      )}

      {/* Current Saved / Active Signature Preview */}
      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2">
          Active Signature Preview (Embedded on PDF)
        </div>
        {value ? (
          <div className="h-16 bg-white border border-[#E2E8F0] rounded flex items-center justify-center p-2">
            <img
              src={value}
              alt="User signature preview"
              className="max-h-12 w-auto object-contain"
            />
          </div>
        ) : (
          <div className="h-16 bg-white border border-[#E2E8F0] rounded flex items-center justify-center text-xs text-[#94A3B8]">
            No signature saved yet
          </div>
        )}
      </div>
    </div>
  );
};
