"use client";

import { useRef, useState } from "react";
import { Check, EyeSlash, Trash } from "@phosphor-icons/react";

interface Mask {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface MaskEditorProps {
  source: string;
  onSave(blob: Blob, preview: string): void;
  onCancel(): void;
}

export function MaskEditor({ source, onSave, onCancel }: MaskEditorProps) {
  const container = useRef<HTMLDivElement>(null);
  const [masks, setMasks] = useState<Mask[]>([]);
  const [draft, setDraft] = useState<Mask | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);

  const point = (event: React.PointerEvent) => {
    const rect = container.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };
  const pointerDown = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    origin.current = point(event);
    setDraft({ ...origin.current, width: 0, height: 0 });
  };
  const pointerMove = (event: React.PointerEvent) => {
    if (!origin.current) return;
    const current = point(event);
    setDraft({
      x: Math.min(origin.current.x, current.x),
      y: Math.min(origin.current.y, current.y),
      width: Math.abs(origin.current.x - current.x),
      height: Math.abs(origin.current.y - current.y),
    });
  };
  const pointerUp = () => {
    if (draft && draft.width > 0.01 && draft.height > 0.01) {
      setMasks((current) => [...current, draft]);
    }
    origin.current = null;
    setDraft(null);
  };
  const save = async () => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The masked capture could not be prepared.");
    context.drawImage(image, 0, 0);
    context.fillStyle = "#171512";
    for (const mask of masks) {
      context.fillRect(
        mask.x * canvas.width,
        mask.y * canvas.height,
        mask.width * canvas.width,
        mask.height * canvas.height,
      );
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value
            ? resolve(value)
            : reject(new Error("Capture encoding failed.")),
        "image/png",
        0.9,
      ),
    );
    onSave(blob, canvas.toDataURL("image/png"));
  };

  return (
    <div className="fb-mask" data-feedbackbox-ignore>
      <div className="fb-mask__header">
        <div>
          <strong>Mask anything private</strong>
          <span>Drag over names, scores, or personal details.</span>
        </div>
        <EyeSlash size={21} weight="bold" />
      </div>
      <div
        className="fb-mask__canvas"
        ref={container}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={source} alt="Screenshot to redact" draggable={false} />
        {[...masks, ...(draft ? [draft] : [])].map((mask, index) => (
          <span
            className="fb-mask__block"
            key={`${mask.x}-${mask.y}-${index}`}
            style={{
              left: `${mask.x * 100}%`,
              top: `${mask.y * 100}%`,
              width: `${mask.width * 100}%`,
              height: `${mask.height * 100}%`,
            }}
          />
        ))}
      </div>
      <div className="fb-mask__actions">
        <button
          type="button"
          className="fb-button fb-button--quiet"
          onClick={() => setMasks([])}
        >
          <Trash size={16} /> Clear masks
        </button>
        <span className="fb-mask__spacer" />
        <button
          type="button"
          className="fb-button fb-button--quiet"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="fb-button fb-button--primary"
          onClick={() => void save()}
        >
          <Check size={16} weight="bold" /> Use capture
        </button>
      </div>
    </div>
  );
}
