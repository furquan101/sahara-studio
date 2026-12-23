"use client";

/**
 * Screenshot helpers for the feedback widget.
 *
 * The page is redrawn onto a canvas by modern-screenshot, so no browser
 * permission prompt appears and it works on iOS, where screen capture APIs
 * do not exist. The widget itself is filtered out of every capture.
 */
import { domToCanvas } from "modern-screenshot";

export type CaptureKind = "screenshot" | "upload";

export type Capture = {
  id: string;
  kind: CaptureKind;
  name: string;
  /** JPEG or PNG data URL, already compressed for upload. */
  dataUrl: string;
  /** Extra detail for the report, such as the screen and scroll position. */
  note?: string;
};

/** Anything inside this attribute is left out of screenshots. */
export const FEEDBACK_ROOT_ATTR = "data-sahra-feedback";

// Keep uploads well under the server's 4MB request limit.
const MAX_EDGE = 1800;
const JPEG_QUALITY = 0.84;

export function newCaptureId() {
  return Math.random().toString(36).slice(2, 10);
}

function isWidgetNode(node: Node) {
  return node instanceof Element && node.hasAttribute(FEEDBACK_ROOT_ATTR);
}

// Media elements are left out: videos and audio that only load on play
// never finish loading, so the capture would wait out its timeout. Every
// video on Sahara sits over a still of its own first frame, so the
// screenshot still shows the right picture.
function keepInCapture(node: Node) {
  return !isWidgetNode(node) && !(node instanceof HTMLMediaElement);
}

/** Draw what is on screen right now (the viewport, not the whole page). */
export async function captureViewport(): Promise<HTMLCanvasElement> {
  const width = window.innerWidth;
  const height = window.innerHeight;
  return domToCanvas(document.body, {
    width,
    height,
    scale: Math.min(window.devicePixelRatio || 1, 2),
    backgroundColor: getComputedStyle(document.body).backgroundColor || "#111214",
    // Shift the page so the capture starts at the current scroll position.
    style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`, transformOrigin: "0 0" },
    filter: keepInCapture,
    // Give up on any single slow image rather than stall the whole capture.
    timeout: 2500,
  });
}

/** Scale a canvas down to MAX_EDGE and encode it for upload. */
export function canvasToDataUrl(canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png" = "image/jpeg") {
  const ratio = Math.min(1, MAX_EDGE / Math.max(canvas.width, canvas.height));
  if (ratio === 1) return canvas.toDataURL(type, JPEG_QUALITY);
  const out = document.createElement("canvas");
  out.width = Math.round(canvas.width * ratio);
  out.height = Math.round(canvas.height * ratio);
  out.getContext("2d")!.drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL(type, JPEG_QUALITY);
}

/** Read an uploaded or pasted image and compress it like a screenshot. */
export async function fileToDataUrl(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return canvasToDataUrl(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}
