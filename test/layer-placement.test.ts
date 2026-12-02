import { beforeEach, describe, expect, it } from "vitest";
import type { FramePair } from "../src/frames";
import { layerPlacement } from "../src/placement";
import { initRuntime } from "../src/runtime";
import type { SafelightAPI } from "../src/safelight";
import { VisualizeLayer } from "../src/VisualizeLayer";
import { fakeReact, mount } from "./support/fake-host";

// The round-5 rig at Fit on 3.2.8: the photo canvas was a 2748×1836 box scaled
// by 0.345393 onto 256,165.0685 to 1205.1407,799.2106. The layer, a 949×634 box
// scaled by about 1.0002 onto the same rect, still painted a device row under the
// photo and a device column past its right edge at 50 %: Chromium snaps two
// quads of the same CSS rect differently when their boxes differ.
const FRAME = { width: 2748, height: 1836 };
const SCALE = (1205.1407 - 256) / FRAME.width;
const RECT = { x: 256, y: 165.0685, w: FRAME.width * SCALE, h: FRAME.height * SCALE };

const TRANSFORM = /^translate\(([-\d.e]+)px, ([-\d.e]+)px\) scale\(([-\d.e]+)(?:, ([-\d.e]+))?\)$/;

/** The box's edges once its transform applies: translate(x, y) scale(sx[, sy]) about 0 0. */
function placedEdges(style: Record<string, unknown>) {
  const m = TRANSFORM.exec(String(style.transform));
  if (!m) throw new Error(`unexpected transform ${String(style.transform)}`);
  const [tx, ty, sx] = m.slice(1, 4).map(Number);
  const sy = m[4] === undefined ? sx : Number(m[4]);
  const w = parseFloat(String(style.width));
  const h = parseFloat(String(style.height));
  return { left: tx, top: ty, right: tx + w * sx, bottom: ty + h * sy };
}

describe("layerPlacement", () => {
  it("lays the box out at the frame's own size, as core lays out the photo canvas", () => {
    const style = layerPlacement(RECT, FRAME);
    expect(style).toMatchObject({ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", willChange: "transform" });
    expect(style.width).toBe("2748px");
    expect(style.height).toBe("1836px");
  });

  it("scales the box by one factor when both axes share it, as core writes the photo canvas's", () => {
    const style = layerPlacement(RECT, FRAME);
    expect(style.transform).toBe(`translate(256px, 165.0685px) scale(${RECT.w / FRAME.width})`);
  });

  it("moves and scales the box onto the rect with its transform", () => {
    const edges = placedEdges(layerPlacement(RECT, FRAME) as Record<string, unknown>);
    expect(edges.left).toBe(RECT.x);
    expect(edges.top).toBe(RECT.y);
    expect(edges.right).toBeCloseTo(RECT.x + RECT.w, 9);
    expect(edges.bottom).toBeCloseTo(RECT.y + RECT.h, 9);
  });

  it("scales each axis on its own where they differ", () => {
    const rect = { x: 4, y: 5, w: 300, h: 100 };
    const style = layerPlacement(rect, { width: 600, height: 400 });
    expect(style.transform).toBe("translate(4px, 5px) scale(0.5, 0.25)");
    expect(placedEdges(style as Record<string, unknown>)).toEqual({ left: 4, top: 5, right: 304, bottom: 105 });
  });
});

describe("VisualizeLayer", () => {
  beforeEach(() => {
    initRuntime({ react: fakeReact } as unknown as SafelightAPI);
  });

  it("is placed over the photo as core places the photo canvas, from the frame's size", () => {
    // 1×1 bitmaps read back as the host's blank, so the layer draws nothing.
    const blank = { width: 1, height: 1 } as ImageBitmap;
    const pair: FramePair = { sdr: blank, gain: blank, ...FRAME, nonce: 1, headroom: 2, geometry: "" };
    const el = mount(() => VisualizeLayer({ pair, headroom: 2, rect: RECT })).render();
    expect(el?.type).toBe("canvas");
    expect(el?.props?.style).toEqual({ ...layerPlacement(RECT, FRAME), imageRendering: "pixelated", pointerEvents: "none" });
    expect(el?.props?.style).toMatchObject({ width: "2748px", height: "1836px" });
  });
});
