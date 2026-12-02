import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { FramePair } from "../src/frames";
import { HistogramView } from "../src/HistogramView";
import { HdrPanel } from "../src/Panel";
import { KEY, PANEL_TITLE } from "../src/params";
import { SUPPORT_TEXT } from "../src/preview-support";
import { initRuntime } from "../src/runtime";
import type { SafelightAPI, StoreApi } from "../src/safelight";
import { initStore, store } from "../src/store";
import { createStore, fakeReact, mount, type FakeElement } from "./support/fake-host";

interface DevState {
  photoId: string | null;
  params: object;
  paramBag: Record<string, unknown>;
  previewParamBag?: Record<string, unknown> | null;
  setDynParams: ReturnType<typeof vi.fn>;
  commitEdit: ReturnType<typeof vi.fn>;
}

// Stand-ins the host would supply; the tests find them in the element tree by identity.
const Toggle = () => null;
const Section = () => null;
const Stack = () => null;
const Slider = () => null;
const Panel = () => null;
const Badge = () => null;
const tokens = { textPrimary: "PRIMARY", textMuted: "MUTED", textSecondary: "SECONDARY", accent: "ACCENT" };

let dev: StoreApi<DevState>;
let mediaListeners: (() => void)[];
let mediaMatches: boolean;

const tick = () => new Promise((r) => setTimeout(r, 0));
const isElement = (x: unknown): x is FakeElement => typeof x === "object" && x !== null && "type" in x && "children" in x;

/** Every element in the tree, depth first. */
function walk(el: FakeElement | null): FakeElement[] {
  if (!el) return [];
  return [el, ...el.children.filter(isElement).flatMap(walk)];
}
const ofType = (el: FakeElement | null, type: unknown) => walk(el).filter((e) => e.type === type);
const sliders = (el: FakeElement | null) => ofType(el, Slider);
const textOf = (el: FakeElement): string => el.children.filter((c): c is string => typeof c === "string").join("");
const labelText = (label: unknown): unknown => (isElement(label) ? textOf(label) : label);
const styleHas = (e: FakeElement, prop: string): boolean => {
  const style = e.props?.style;
  return typeof style === "object" && style !== null && prop in style;
};
/** Inline font sizes stay at their pixels under Larger text; the kit's sizes grow with it. */
const inlineFontSizes = (el: FakeElement | null) => walk(el).filter((e) => styleHas(e, "fontSize"));
/** A badge and the tooltip on the span around it, as Base Curve shows a photo's state. */
const badgeOf = (el: FakeElement | null) => {
  const span = walk(el).find((e) => e.type === "span" && e.children.some((c) => isElement(c) && c.type === Badge));
  const badge = span?.children.find((c): c is FakeElement => isElement(c) && c.type === Badge);
  return badge ? { text: textOf(badge), title: span?.props?.title } : null;
};
/** The style of the span around a badge: it lays the pill out, so the pill sits as a Toggle row does. */
const badgeWrapperStyle = (el: FakeElement | null) =>
  walk(el).find((e) => e.type === "span" && e.children.some((c) => isElement(c) && c.type === Badge))?.props?.style;
// A flex row, so the 9 px pill isn't set on the panel's 16 px font and 24 px
// line box (which drops it about 8 px down a 24 px row); at least a Toggle's
// 1rem switch track, the pill centred, and only as wide as the pill.
const BADGE_ROW = { display: "flex", alignItems: "center", justifySelf: "start", minHeight: "1rem" };
// Rows of one height: a Toggle row is its label's line under Larger text
// (13 px at 1.45), taller than the track, and the badge row takes that height.
const EQUAL_ROWS = { display: "grid", gridAutoRows: "1fr" };
/** The Stack holding the preview badge's row. */
const badgeStack = (el: FakeElement | null) =>
  ofType(el, Stack).find((s) => s.children.some((c) => isElement(c) && c.children.some((g) => isElement(g) && g.type === Badge)));

beforeEach(() => {
  mediaListeners = [];
  mediaMatches = false;
  dev = createStore<DevState>(() => ({
    photoId: "p1",
    params: { processVersion: 2 },
    paramBag: { [KEY.on]: 1 },
    setDynParams: vi.fn(),
    commitEdit: vi.fn(() => Promise.resolve()),
  }));
  vi.stubGlobal("window", {
    matchMedia: () => ({
      matches: mediaMatches,
      addEventListener: (_: string, cb: () => void) => mediaListeners.push(cb),
      removeEventListener: (_: string, cb: () => void) => void mediaListeners.splice(mediaListeners.indexOf(cb), 1),
    }),
  });
  initRuntime({
    react: fakeReact,
    stores: { create: createStore, useDevelopStore: dev },
    components: { Slider, Panel },
    ui: { Toggle, Section, Stack, Badge, tokens },
  } as unknown as SafelightAPI);
  initStore();
});

afterEach(() => vi.unstubAllGlobals());

describe("HdrPanel: what it shows", () => {
  it("asks for a photo first, as a badge with the reason in its tooltip", () => {
    dev.setState({ photoId: null });
    const el = mount(HdrPanel).render();
    expect(badgeOf(el)).toEqual({ text: "No photo", title: "Open a photo to edit its HDR." });
    expect(walk(el).some((e) => e.type === "p")).toBe(false);
    expect(inlineFontSizes(el)).toHaveLength(0);
    expect(ofType(el, Toggle)).toHaveLength(0);
  });

  it("names the older processing instead of showing controls, with the fix in its tooltip", () => {
    dev.setState({ params: { processVersion: 1 } });
    const el = mount(HdrPanel).render();
    expect(badgeOf(el)).toEqual({
      text: "Older processing",
      title: "HDR needs the current processing. Use Update processing in the Develop status bar.",
    });
    expect(walk(el).some((e) => e.type === "p")).toBe(false);
    expect(inlineFontSizes(el)).toHaveLength(0);
    expect(ofType(el, Toggle)).toHaveLength(0);
    expect(sliders(el)).toHaveLength(0);
  });

  it("takes core's panel padding in every state, through a Panel named as the dock panel", () => {
    const states = [{ photoId: null }, { params: { processVersion: 1 } }, { paramBag: { [KEY.on]: 0 } }, { paramBag: { [KEY.on]: 1 } }];
    for (const state of states) {
      dev.setState({ photoId: "p1", params: { processVersion: 2 }, paramBag: { [KEY.on]: 1 }, ...state });
      const el = mount(HdrPanel).render();
      expect(el?.type).toBe(Panel);
      expect(el?.props?.title).toBe(PANEL_TITLE);
      expect(walk(el).filter((e) => styleHas(e, "padding"))).toHaveLength(0);
    }
  });

  it("spaces its sections as Detail spaces its slider groups, so the gap between sections matches a row", () => {
    const el = mount(HdrPanel).render();
    const [outer] = ofType(el, Stack);
    expect(outer?.props?.gap).toBe(4);
  });

  it("shows only the switch while HDR is off", () => {
    dev.setState({ paramBag: { [KEY.on]: 0 } });
    const el = mount(HdrPanel).render();
    expect(ofType(el, Toggle)).toHaveLength(1);
    expect(sliders(el)).toHaveLength(0);
    expect(ofType(el, HistogramView)).toHaveLength(0);
  });

  it("shows the histogram, the four sliders and the view toggles while HDR is on", () => {
    const el = mount(HdrPanel).render();
    expect(ofType(el, HistogramView)).toHaveLength(1);
    expect(sliders(el).map((s) => s.props?.label)).toEqual(["Headroom", "Start", "Roll-off", "Protection"]);
    expect(ofType(el, Toggle).map((t) => labelText(t.props?.label))).toEqual(["HDR", "Visualize HDR"]);
  });

  it("keeps the slider labels short enough for core's label column, with the full name as a tooltip", () => {
    const el = mount(HdrPanel).render();
    const [protection] = sliders(el).filter((s) => s.props?.label === "Protection");
    const group = walk(el).find((e) => e.children.includes(protection));
    expect(group?.type).toBe("div");
    expect(group?.props).toMatchObject({ role: "group", "aria-label": "Highlight protection", title: "Highlight protection" });
    for (const s of sliders(el)) expect((s.props?.label as string).length).toBeLessThanOrEqual(10);
  });

  it("gives each slider the stage's range and its default for double-click reset", () => {
    const el = mount(HdrPanel).render();
    const by = Object.fromEntries(sliders(el).map((s) => [s.props?.label as string, s.props]));
    expect(by["Headroom"]).toMatchObject({ value: 2, min: 0.5, max: 4, step: 0.1, defaultValue: 2 });
    expect(by["Start"]).toMatchObject({ value: -0.25, min: -3, max: 0, step: 0.05, defaultValue: -0.25 });
    expect(by["Roll-off"]).toMatchObject({ value: 1.5, min: 0.5, max: 4, defaultValue: 1.5 });
    expect(by["Protection"]).toMatchObject({ value: 50, min: 0, max: 100, step: 1, defaultValue: 50 });
  });

  it("reads the slider values from the photo's bag", () => {
    dev.setState({ paramBag: { [KEY.on]: 1, [KEY.headroom]: 3.2, [KEY.protection]: 10 } });
    const by = Object.fromEntries(sliders(mount(HdrPanel).render()).map((s) => [s.props?.label as string, s.props?.value]));
    expect(by["Headroom"]).toBe(3.2);
    expect(by["Protection"]).toBe(10);
  });

  it("shows a stored value off the slider's step at the nearest step", () => {
    dev.setState({ paramBag: { [KEY.on]: 1, [KEY.start]: -0.15000000000000002, [KEY.protection]: 49.6 } });
    const by = Object.fromEntries(sliders(mount(HdrPanel).render()).map((s) => [s.props?.label as string, s.props?.value]));
    expect(by["Start"]).toBe(-0.15);
    expect(by["Protection"]).toBe(50);
  });

  it("leaves the histogram's headroom to its pair, and shows the photo's on the slider while a preset is hovered", () => {
    dev.setState({
      paramBag: { [KEY.on]: 1, [KEY.headroom]: 3.2 },
      previewParamBag: { [KEY.on]: 1, [KEY.headroom]: 1.5 },
    });
    const el = mount(HdrPanel).render();
    expect(ofType(el, HistogramView)[0].props).not.toHaveProperty("headroom");
    const by = Object.fromEntries(sliders(el).map((s) => [s.props?.label as string, s.props?.value]));
    expect(by["Headroom"]).toBe(3.2);
  });
});

describe("HdrPanel: what it writes", () => {
  it("writes each slider to its own stage key, and commits one undo step on release", () => {
    const el = mount(HdrPanel).render();
    const keys: Record<string, string> = {
      Headroom: KEY.headroom,
      Start: KEY.start,
      "Roll-off": KEY.rolloff,
      Protection: KEY.protection,
    };
    const steps: Record<string, string> = {
      Headroom: "HDR headroom",
      Start: "HDR start",
      "Roll-off": "HDR roll-off",
      Protection: "HDR highlight protection",
    };
    for (const s of sliders(el)) {
      const label = s.props?.label as string;
      (s.props?.onChange as (v: number) => void)(1.5);
      expect(dev.getState().setDynParams).toHaveBeenLastCalledWith({ [keys[label]]: 1.5 });
      (s.props?.onCommit as () => void)();
      expect(dev.getState().commitEdit).toHaveBeenLastCalledWith(steps[label]);
    }
  });

  it("switches HDR on and off as one named edit", () => {
    dev.setState({ paramBag: { [KEY.on]: 0 } });
    const [toggle] = ofType(mount(HdrPanel).render(), Toggle);
    (toggle.props?.onChange as (on: boolean) => void)(true);
    expect(dev.getState().setDynParams).toHaveBeenLastCalledWith({ [KEY.on]: 1 });
    expect(dev.getState().commitEdit).toHaveBeenLastCalledWith("HDR on");
    (toggle.props?.onChange as (on: boolean) => void)(false);
    expect(dev.getState().setDynParams).toHaveBeenLastCalledWith({ [KEY.on]: 0 });
    expect(dev.getState().commitEdit).toHaveBeenLastCalledWith("HDR off");
  });
});

describe("HdrPanel: the view toggles", () => {
  const toggle = (el: FakeElement | null, name: string) => ofType(el, Toggle).find((t) => labelText(t.props?.label) === name);

  it("shows a badge naming why in place of the preview switch while the display can't show it", () => {
    store().getState().setSupport("no-hdr-display");
    const el = mount(HdrPanel).render();
    expect(toggle(el, "HDR preview")).toBeUndefined();
    expect(badgeOf(el)).toEqual({ text: "HDR preview: no HDR display", title: SUPPORT_TEXT["no-hdr-display"] });
    expect(walk(el).some((e) => e.type === "p")).toBe(false);
  });

  it("names each reason on its badge", () => {
    store().getState().setSupport("no-webgpu");
    expect(badgeOf(mount(HdrPanel).render())).toEqual({ text: "HDR preview: no WebGPU", title: SUPPORT_TEXT["no-webgpu"] });
    store().getState().setSupport("checking");
    expect(badgeOf(mount(HdrPanel).render())).toEqual({ text: "HDR preview: checking…", title: SUPPORT_TEXT.checking });
  });

  it("sits the preview badge in a row as tall as a Toggle's, not on the panel's text line", () => {
    store().getState().setSupport("no-hdr-display");
    expect(badgeWrapperStyle(mount(HdrPanel).render())).toEqual(BADGE_ROW);
  });

  it("gives the preview badge's row the height of the Visualize HDR Toggle row beside it", () => {
    store().getState().setSupport("no-hdr-display");
    const view = badgeStack(mount(HdrPanel).render());
    expect(view?.props?.style).toEqual(EQUAL_ROWS);
    expect(view?.children.some((c) => isElement(c) && c.type === Toggle && c.props?.label === "Visualize HDR")).toBe(true);
  });

  it("sits the no-photo and older-processing badges the same way", () => {
    dev.setState({ photoId: null });
    expect(badgeWrapperStyle(mount(HdrPanel).render())).toEqual(BADGE_ROW);
    dev.setState({ photoId: "p1", params: { processVersion: 1 } });
    expect(badgeWrapperStyle(mount(HdrPanel).render())).toEqual(BADGE_ROW);
  });

  it("turns the preview on where it is supported, with no reason shown", () => {
    store().getState().setSupport("ok");
    const el = mount(HdrPanel).render();
    const preview = toggle(el, "HDR preview");
    expect(preview?.props?.label).toBe("HDR preview");
    (preview?.props?.onChange as (on: boolean) => void)(true);
    expect(store().getState().preview).toBe(true);
    expect(badgeOf(el)).toBeNull();
    expect(walk(el).some((e) => e.type === "p")).toBe(false);
  });

  it("drops the switch once the display stops supporting a preview that was on", () => {
    store().getState().setSupport("ok");
    store().getState().setPreview(true);
    expect(toggle(mount(HdrPanel).render(), "HDR preview")?.props?.checked).toBe(true);
    store().getState().setSupport("no-webgpu");
    expect(toggle(mount(HdrPanel).render(), "HDR preview")).toBeUndefined();
  });

  it("switches Visualize HDR", () => {
    const visualize = toggle(mount(HdrPanel).render(), "Visualize HDR");
    (visualize?.props?.onChange as (on: boolean) => void)(true);
    expect(store().getState().visualize).toBe(true);
  });
});

describe("HdrPanel: lifetime", () => {
  it("counts itself as an open panel while mounted", () => {
    const view = mount(HdrPanel);
    view.render();
    expect(store().getState().panels).toBe(1);
    view.unmount();
    expect(store().getState().panels).toBe(0);
  });

  // The check runs from activate() on (store.watchSupport), since the preview
  // shows with the panel closed; the panel only reads its answer.
  it("neither checks the display nor listens to it", async () => {
    const view = mount(HdrPanel);
    view.render();
    await tick();
    expect(mediaListeners).toHaveLength(0);
    expect(store().getState().support).toBe("checking");
    view.unmount();
  });
});

describe("HistogramView", () => {
  const frame = (...px: number[][]) => ({ data: Uint8ClampedArray.from(px.flat()), width: px.length, height: 1 });
  const WHITE = [255, 255, 255, 255];
  const bitmap = () => ({ width: 2, height: 1, close: () => {} }) as unknown as ImageBitmap;
  const capturedAt = (headroom: number): FramePair => ({ sdr: bitmap(), gain: bitmap(), width: 2, height: 1, nonce: 1, headroom, geometry: "" });
  /** One pixel at SDR white with no gain, one lifted to the top of the range. */
  const samples = () => ({ sdr: frame(WHITE, WHITE), gain: frame([0, 0, 0, 255], [255, 0, 0, 255]) });
  const bars = (el: FakeElement | null) => (el?.children ?? []).filter(isElement).filter((e) => e.type === "rect");

  it("keeps its height with no frame, as core's histogram does, naming it only in a tooltip", () => {
    const el = mount(() => HistogramView()).render();
    expect(el?.type).toBe("div");
    expect(el?.props).toMatchObject({ title: "No frame", role: "img", "aria-label": "HDR histogram: no frame" });
    expect((el?.props?.style as { height: number }).height).toBe(56);
    expect(textOf(el!)).toBe("");
    expect(inlineFontSizes(el)).toHaveLength(0);
  });

  it("decodes with the headroom its pair was captured with, not the photo's current one", () => {
    dev.setState({ paramBag: { [KEY.on]: 1, [KEY.headroom]: 3 } });
    store().getState().setPair(capturedAt(2), samples());
    const view = mount(() => HistogramView());
    let el = view.render();
    // Stops -8 to 2, four bins a stop; the lifted pixel lands in the top bin.
    expect(bars(el)).toHaveLength(40);
    expect(bars(el)[39].props).toMatchObject({ height: 56 });

    store().getState().setPair(capturedAt(3), samples());
    el = view.render();
    expect(bars(el)).toHaveLength(44);
    expect(bars(el)[43].props).toMatchObject({ height: 56 });
  });

  // The accent is the muted grey in some themes (Safelight Light, Graphite);
  // primary and muted text differ in every theme.
  it("draws one bar per bin, SDR in the muted text colour and above SDR white in the primary text colour", () => {
    store().getState().setPair(capturedAt(2), samples());
    const el = mount(() => HistogramView()).render();
    expect(el?.type).toBe("svg");
    expect(el?.props?.viewBox).toBe("0 0 40 56");
    const drawn = bars(el);
    expect(drawn).toHaveLength(40);
    // SDR white closes the last SDR bin (index 31); the lifted pixel lands in the top bin.
    expect(drawn[31].props).toMatchObject({ fill: "MUTED", height: 56 });
    expect(drawn[39].props).toMatchObject({ fill: "PRIMARY", height: 56 });
    expect(drawn.filter((b) => b.props?.height !== 0)).toHaveLength(2);
    // The boundary is exact: bin 31 is the last SDR bin, bin 32 the first above white.
    expect(drawn.map((b) => b.props?.fill)).toEqual(Array.from({ length: 40 }, (_, i) => (i < 32 ? "MUTED" : "PRIMARY")));
    const line = (el?.children ?? []).filter(isElement).find((e) => e.type === "line");
    expect(line?.props).toMatchObject({ x1: 32, x2: 32, stroke: "SECONDARY" });
  });
});
