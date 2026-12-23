"use client";

/**
 * Mark up a screenshot before sending it: draw, point, box, or black out
 * anything private. Every stroke is kept as a shape and the image is redrawn
 * from the original each time, so Undo is exact and redaction is burned into
 * the exported pixels (a solid fill, not a reversible blur).
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type Tool = "pen" | "arrow" | "box" | "redact";
type Point = { x: number; y: number };
type Shape = { tool: Tool; points: Point[] };

const TOOLS: Array<{ id: Tool; label: string; hint: string }> = [
  { id: "pen", label: "Draw", hint: "Draw freehand" },
  { id: "arrow", label: "Arrow", hint: "Point at something" },
  { id: "box", label: "Box", hint: "Box an area" },
  { id: "redact", label: "Hide", hint: "Black out private details" },
];

const INK = "#ff6278";

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, scale: number) {
  const [start, ...rest] = shape.points;
  const end = shape.points.at(-1) ?? start;
  if (!start) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 4 * scale;
  ctx.strokeStyle = INK;
  if (shape.tool === "pen") {
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    rest.forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.stroke();
  } else if (shape.tool === "box") {
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else if (shape.tool === "redact") {
    ctx.fillStyle = "#000";
    ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
  } else {
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const head = 18 * scale;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.lineTo(end.x - head * Math.cos(angle - Math.PI / 7), end.y - head * Math.sin(angle - Math.PI / 7));
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - head * Math.cos(angle + Math.PI / 7), end.y - head * Math.sin(angle + Math.PI / 7));
    ctx.stroke();
  }
  ctx.restore();
}

export function Annotator({ src, onCancel, onSave }: { src: string; onCancel: () => void; onSave: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef<Shape | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [ready, setReady] = useState(false);

  const redraw = useCallback((extra?: Shape | null) => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Line widths scale with the image, so strokes look the same on any size.
    const scale = canvas.width / canvas.getBoundingClientRect().width || 1;
    [...shapes, ...(extra ? [extra] : [])].forEach((shape) => drawShape(ctx, shape, scale));
  }, [shapes]);

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      setReady(true);
    };
    image.src = src;
  }, [src]);

  useEffect(() => {
    if (ready) redraw();
  }, [ready, redraw]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") setShapes((current) => current.slice(0, -1));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  const toImagePoint = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const canvas = event.currentTarget;
    const box = canvas.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * canvas.width, y: ((event.clientY - box.top) / box.height) * canvas.height };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = { tool, points: [toImagePoint(event)] };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const shape = drawingRef.current;
    if (!shape) return;
    const point = toImagePoint(event);
    shape.points = shape.tool === "pen" ? [...shape.points, point] : [shape.points[0], point];
    redraw(shape);
  };
  const onPointerUp = () => {
    const shape = drawingRef.current;
    drawingRef.current = null;
    if (shape && shape.points.length > 1) setShapes((current) => [...current, shape]);
  };

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    redraw();
    onSave(canvas.toDataURL("image/jpeg", 0.86));
  };

  return <div className="sfb-annotator" role="dialog" aria-modal="true" aria-label="Mark up screenshot">
    <div className="sfb-annotator-bar">
      <div className="sfb-annotator-tools" role="toolbar" aria-label="Markup tools">
        {TOOLS.map((item) => <button key={item.id} type="button" className={tool === item.id ? "is-active" : ""} aria-pressed={tool === item.id} title={item.hint} onClick={() => setTool(item.id)}>{item.label}</button>)}
        <span className="sfb-annotator-divider" aria-hidden="true" />
        <button type="button" onClick={() => setShapes((current) => current.slice(0, -1))} disabled={!shapes.length}>Undo</button>
        <button type="button" onClick={() => setShapes([])} disabled={!shapes.length}>Clear</button>
      </div>
      <div className="sfb-annotator-actions">
        <button type="button" className="sfb-ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="sfb-primary" onClick={save} disabled={!ready}>Done</button>
      </div>
    </div>
    <div className="sfb-annotator-stage">
      <canvas ref={canvasRef} className={`is-${tool}`} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} />
    </div>
    <p className="sfb-annotator-tip">{tool === "redact" ? "Drag over names, emails or anything private. It’s blacked out before sending." : "Drag on the screenshot to mark it up."}</p>
  </div>;
}
