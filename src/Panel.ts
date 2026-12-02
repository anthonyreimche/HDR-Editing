// The Develop panel "HDR": the per-photo switch, the HDR histogram, the
// rendition sliders, and the two view toggles. A state the panel can't act on
// (no photo, older processing, no HDR preview here) is a badge whose tooltip
// says why, as Base Curve shows its own: the kit's Text, and Toggle's and
// Slider's disabled and title, need Safelight 3.2.9.

import type { CSSProperties, ReactElement } from "react";
import { HistogramView } from "./HistogramView";
import { DEFAULTS, isCurrentProcessing, KEY, PANEL_TITLE, paramsPatch, readParams } from "./params";
import { SUPPORT_TEXT, type PreviewSupport } from "./preview-support";
import { api, h } from "./runtime";
import { store } from "./store";

type SliderKey = "headroom" | "start" | "rolloff" | "protection";

const NO_PHOTO = "Open a photo to edit its HDR.";
const OLDER_PROCESSING = "HDR needs the current processing. Use Update processing in the Develop status bar.";

const PREVIEW_BADGE: Readonly<Record<Exclude<PreviewSupport, "ok">, string>> = {
  checking: "HDR preview: checking…",
  "no-hdr-display": "HDR preview: no HDR display",
  "no-webgpu": "HDR preview: no WebGPU",
};

// The span carrying a badge's tooltip is a flex row: as plain text it sets the
// 9 px pill on the panel's 24 px line, about 8 px low. It is at least a
// Toggle's 1rem switch track, the pill centred, and only as wide as the pill.
const BADGE_ROW: CSSProperties = { display: "flex", alignItems: "center", justifySelf: "start", minHeight: "1rem" };

// A Toggle row is its label's line where that is taller than the track, as
// under Larger text. Rows of one height give the preview badge's row the
// Visualize HDR row's height, whatever sets it.
const EQUAL_ROWS: CSSProperties = { display: "grid", gridAutoRows: "1fr" };

const decimalsOf = (s: number): number => (String(s).split(".")[1] ?? "").length;
const snap = (v: number, s: number): number => Number((Math.round(v / s) * s).toFixed(decimalsOf(s)));

export function HdrPanel(): ReactElement {
  const { useEffect } = api().react;
  const { Slider, Panel } = api().components;
  const { Toggle, Section, Stack, Badge } = api().ui;
  const dev = api().stores.useDevelopStore;
  const paramBag = dev((s) => s.paramBag);
  const params = dev((s) => s.params);
  const photoId = dev((s) => s.photoId);
  const session = store()();
  const p = readParams(paramBag);

  useEffect(() => store().getState().panelMounted(), []);

  const write = (patch: Record<string, number>) => dev.getState().setDynParams(patch);
  const commit = (what: string) => void dev.getState().commitEdit(`HDR ${what}`);
  const badge = (text: string, title: string) => h("span", { title, style: BADGE_ROW }, h(Badge, null, text));
  // Core's Panel, titled as the dock panel is registered, renders only its
  // content with core's panel padding.
  const panel = (content: ReactElement) => h(Panel, { title: PANEL_TITLE }, content);

  if (!photoId) return panel(badge("No photo", NO_PHOTO));
  if (!isCurrentProcessing(params)) return panel(badge("Older processing", OLDER_PROCESSING));

  // `name` is the full name, for the undo step and, under a short label, the
  // tooltip: core's label column wraps a label much past ten letters.
  const slider = (label: string, key: SliderKey, min: number, max: number, step: number, name = label) => {
    const control = h(Slider, {
      key,
      label,
      value: snap(p[key], step),
      min,
      max,
      step,
      defaultValue: DEFAULTS[key],
      onChange: (v: number) => write({ [KEY[key]]: v }),
      onCommit: () => commit(name.toLowerCase()),
    });
    return name === label ? control : h("div", { key, role: "group", "aria-label": name, title: name }, control);
  };

  const preview =
    session.support === "ok"
      ? h(Toggle, {
          checked: session.preview,
          label: "HDR preview",
          onChange: (on: boolean) => store().getState().setPreview(on),
        })
      : badge(PREVIEW_BADGE[session.support], SUPPORT_TEXT[session.support]);

  return panel(
    h(
      Stack,
      { gap: 4 },
      h(Toggle, {
        key: "on",
        checked: p.on,
        label: "HDR",
        onChange: (on: boolean) => {
          write(paramsPatch({ on }));
          commit(on ? "on" : "off");
        },
      }),
      p.on ? h(HistogramView, { key: "histogram" }) : null,
      p.on
        ? h(
            Section,
            { key: "rendition", title: "Rendition" },
            h(
              Stack,
              { gap: 2 },
              slider("Headroom", "headroom", 0.5, 4, 0.1),
              slider("Start", "start", -3, 0, 0.05),
              slider("Roll-off", "rolloff", 0.5, 4, 0.1),
              slider("Protection", "protection", 0, 100, 1, "Highlight protection"),
            ),
          )
        : null,
      p.on
        ? h(
            Section,
            { key: "view", title: "View" },
            h(
              Stack,
              { gap: 4, style: EQUAL_ROWS },
              preview,
              h(Toggle, { checked: session.visualize, label: "Visualize HDR", onChange: (on: boolean) => store().getState().setVisualize(on) }),
            ),
          )
        : null,
    ),
  );
}
