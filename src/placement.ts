import type { CSSProperties } from "react";
import type { OverlayRect } from "./safelight";

/** A frame's size in its own pixels, the size core lays the photo canvas out at. */
export interface FrameSize {
  width: number;
  height: number;
}

/** A layer over the Develop canvas, placed exactly as core places the canvas
 *  itself: a box at the origin at the frame's own size, moved and scaled onto
 *  the rect by a transform on its own compositor layer. Chromium snaps the
 *  fractional device edges of two quads with the same CSS rect differently when
 *  their boxes differ, so a box of any other size can paint a device row or
 *  column past the photo. */
export function layerPlacement(rect: OverlayRect, frame: FrameSize): CSSProperties {
  const w = Math.max(1, frame.width);
  const h = Math.max(1, frame.height);
  const sx = rect.w / w;
  const sy = rect.h / h;
  return {
    position: "absolute",
    left: 0,
    top: 0,
    width: `${w}px`,
    height: `${h}px`,
    transformOrigin: "0 0",
    transform: `translate(${rect.x}px, ${rect.y}px) scale(${sx === sy ? sx : `${sx}, ${sy}`})`,
    willChange: "transform",
  };
}
