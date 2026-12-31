// HDR Editing in the interface's language (Safelight 3.2.11, #326). Its text
// is keyed by the English: the panel, the histogram and the export notices
// read it through api.i18n, and what it registers (the panel's title,
// Preferences ▸ HDR Editing, the Export panel's HDR section) Safelight
// translates under the same keys. Every locale file translates every key the
// extension shows.

import { readdir, readFile } from "fs/promises";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { HDR_FROM, HDR_FROM_LESS, NEEDS_JPEG, NEEDS_RASTER, WITHOUT_HDR, WITHOUT_METADATA, describeFallbacks } from "../src/export";
import { HistogramView } from "../src/HistogramView";
import { activate, deactivate } from "../src/index";
import { KEY } from "../src/params";
import { HdrPanel } from "../src/Panel";
import type { PreviewSupport } from "../src/preview-support";
import { initRuntime } from "../src/runtime";
import type {
  ExportProcessorContribution,
  ExportProcessorField,
  PanelContribution,
  SafelightAPI,
  SettingsContribution,
} from "../src/safelight";
import { initStore, store } from "../src/store";
import manifest from "../safelight.json";
import { createStore, fakeI18n, fakeReact, mount, type FakeElement } from "./support/fake-host";

const LOCALES = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
let files: string[] = [];
const tables = new Map<string, Record<string, string>>();
beforeAll(async () => {
  files = (await readdir(LOCALES)).map((f) => f.replace(/\.json$/, "")).sort();
  for (const code of files) tables.set(code, JSON.parse(new TextDecoder().decode(await readFile(join(LOCALES, `${code}.json`)))));
});
const locale = (code: string): Record<string, string> => {
  const table = tables.get(code);
  if (!table) throw new Error(`no locales/${code}.json`);
  return table;
};
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

const Toggle = () => null;
const Section = () => null;
const Stack = () => null;
const Slider = () => null;
const Panel = () => null;
const Badge = () => null;
const tokens = { textPrimary: "PRIMARY", textMuted: "MUTED", textSecondary: "SECONDARY", accent: "ACCENT" };

interface DevState {
  photoId: string | null;
  params: object;
  paramBag: Record<string, unknown>;
  setDynParams(patch: Record<string, unknown>): void;
  commitEdit(label: string): Promise<void>;
}

const isElement = (x: unknown): x is FakeElement => typeof x === "object" && x !== null && "type" in x && "children" in x;
const walk = (el: FakeElement | null): FakeElement[] => (el ? [el, ...el.children.filter(isElement).flatMap(walk)] : []);

beforeEach(() => {
  vi.stubGlobal("window", {
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
});

afterEach(() => {
  deactivate();
  vi.unstubAllGlobals();
});

/** What activate registers, on a host that keeps it. */
function registered(i18n: SafelightAPI["i18n"]) {
  const panels: PanelContribution[] = [];
  const settings: SettingsContribution[] = [];
  const processors: ExportProcessorContribution[] = [];
  activate({
    version: 1,
    extensionId: "hdr-editing",
    registerProcessingStage: () => {},
    registerPanel: (c: PanelContribution) => void panels.push(c),
    registerSlot: () => {},
    registerSettings: (c: SettingsContribution) => void settings.push(c),
    registerExportProcessor: (c: ExportProcessorContribution) => void processors.push(c),
    stores: { create: createStore },
    i18n,
  } as unknown as SafelightAPI);
  return { panels, settings, processors };
}

/** The panel's host, with the photo in `dev` and the session in `support`. */
function panelHost(dev: Partial<DevState>, i18n: SafelightAPI["i18n"], support: PreviewSupport = "ok") {
  const useDevelopStore = createStore<DevState>(() => ({
    photoId: "p1",
    params: { processVersion: 2 },
    paramBag: { [KEY.on]: 1 },
    setDynParams: () => {},
    commitEdit: () => Promise.resolve(),
    ...dev,
  }));
  initRuntime({
    react: fakeReact,
    stores: { create: createStore, useDevelopStore },
    components: { Slider, Panel },
    ui: { Toggle, Section, Stack, Badge, tokens },
    i18n,
  } as unknown as SafelightAPI);
  initStore();
  store().getState().setSupport(support);
}

const fieldKeys = (f: ExportProcessorField): string[] => [
  f.label,
  ...(f.hint ? [f.hint] : []),
  ...(f.type === "select" ? f.options.map((o) => o.label) : []),
];

/** Every key HDR Editing shows: what it registers, the panel in every state
 *  (no photo, older processing, each HDR preview state), the empty histogram,
 *  and each export notice. */
function shownKeys(): string[] {
  const { i18n, asked } = fakeI18n();
  const keys = new Set<string>([manifest.name]);
  const r = registered(i18n);
  for (const p of r.panels) keys.add(p.title);
  for (const s of r.settings) {
    if (s.title) keys.add(s.title);
    for (const f of s.fields) for (const k of fieldKeys(f)) keys.add(k);
  }
  for (const p of r.processors) {
    keys.add(p.label);
    for (const f of p.settings ?? []) for (const k of fieldKeys(f)) keys.add(k);
  }
  deactivate();

  const states: [Partial<DevState>, PreviewSupport][] = [
    [{ photoId: null }, "ok"],
    [{ params: { processVersion: 1 } }, "ok"],
    [{}, "ok"],
    [{}, "checking"],
    [{}, "no-hdr-display"],
    [{}, "no-webgpu"],
  ];
  for (const [dev, support] of states) {
    panelHost(dev, i18n, support);
    mount(HdrPanel).render();
    mount(HistogramView).render();
  }

  const fallback = (problem: string) => ({ label: "IMG_1.jpg", problem });
  const t = i18n.t;
  for (const problem of [WITHOUT_HDR + NEEDS_JPEG, WITHOUT_HDR + NEEDS_RASTER, WITHOUT_HDR + "a fault", WITHOUT_METADATA, ...Object.values(HDR_FROM), HDR_FROM_LESS]) {
    describeFallbacks([fallback(problem)], t);
  }
  describeFallbacks([fallback(WITHOUT_METADATA), fallback(WITHOUT_METADATA)], t);
  for (const k of asked) keys.add(k);
  keys.delete("a fault");
  return [...keys].sort();
}

describe("HDR Editing in other languages", () => {
  it("declares the languages it ships, and needs the Safelight that reads them", () => {
    expect([...manifest.languages.available].sort()).toEqual(files);
    expect(manifest.minAppVersion).toBe("3.2.11");
  });

  it("translates every key it shows, in every language, with the same placeholders", () => {
    const keys = shownKeys();
    for (const code of manifest.languages.available) {
      const table = locale(code);
      expect(keys.filter((k) => !(k in table)), `${code} is missing`).toEqual([]);
      expect(Object.keys(table).filter((k) => !keys.includes(k)), `${code} has unused`).toEqual([]);
      for (const k of keys) expect(placeholders(table[k]), `${code} ${k}`).toEqual(placeholders(k));
    }
  });

  it("labels the panel in the language in use, under its English id, and keeps Undo's step names in English", () => {
    const de = locale("de");
    const commits: string[] = [];
    panelHost({ commitEdit: (label) => Promise.resolve(void commits.push(label)) }, fakeI18n("de", de).i18n);
    const el = mount(HdrPanel).render();
    expect(el?.props).toMatchObject({ id: "HDR", title: de.HDR });
    const sliders = walk(el).filter((e) => e.type === Slider);
    expect(sliders.map((s) => s.props?.label)).toEqual([de.Headroom, de.Start, de["Roll-off"], de.Protection]);
    const protection = walk(el).find((e) => e.props?.role === "group");
    expect(protection?.props?.title).toBe(de["Highlight protection"]);
    (sliders[3].props?.onCommit as () => void)();
    expect(commits).toEqual(["HDR highlight protection"]);
  });

  it("names the photos that fell short in the language in use, keeping a fault's own message", () => {
    const fr = locale("fr");
    const { t } = fakeI18n("fr", fr).i18n;
    expect(describeFallbacks([{ label: "IMG_1.jpg", problem: WITHOUT_HDR + NEEDS_JPEG }], t)).toBe(
      fr["{name} was exported without HDR: {reason}"].replace("{name}", "IMG_1.jpg").replace("{reason}", fr[NEEDS_JPEG]),
    );
    expect(describeFallbacks([{ label: "IMG_1.jpg", problem: WITHOUT_HDR + "wasm missing" }], t)).toContain("wasm missing");
    expect(describeFallbacks([{ label: "IMG_1.jpg", problem: HDR_FROM.preview }], t)).toBe(fr[`{name} ${HDR_FROM.preview}`].replace("{name}", "IMG_1.jpg"));
  });
});
