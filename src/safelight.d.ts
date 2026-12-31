// The slice of Safelight's extension API this extension touches, mirrored from
// the app's src/extensions/types.ts, src/extensions/ui-kit.tsx and the
// develop store. Extensions are standalone bundles, so the host's source is
// not on the type path; React types come from @types/react (dev only).

import type { ComponentType, CSSProperties, ReactNode } from "react";

export interface StoreApi<T> {
  (): T;
  <U>(selector: (state: T) => U): U;
  getState(): T;
  setState(partial: Partial<T> | ((s: T) => Partial<T>)): void;
  subscribe(listener: (state: T, prev: T) => void): () => void;
}

export type StateCreator<T> = (
  set: (partial: Partial<T> | ((s: T) => Partial<T>)) => void,
  get: () => T,
) => T;

/** Core develop params: opaque here, only ever handed back to core. */
export type DevelopParams = Record<string, unknown> & { readonly __develop: unique symbol };

export interface DevelopStoreState {
  photoId: string | null;
  params: DevelopParams;
  previewParams: DevelopParams | null;
  /** Extension stage params by qualified key. Values come back from sidecar
   *  JSON, so they are read defensively (params.ts). */
  paramBag: Record<string, unknown>;
  /** Render-only override of `paramBag` while a preset is hovered; null
   *  otherwise. The canvas draws this one when it is set. */
  previewParamBag: Record<string, unknown> | null;
  /** Recomputed by core after every settled render. */
  histogram: object | null;
  /** Per-panel preview-off (view-only, momentary), keyed by panel id: the
   *  live render leaves a bypassed panel's contribution out, and the stored
   *  edit is untouched. */
  bypassedPanels: Record<string, boolean>;
  setDynParams(patch: Record<string, unknown>): void;
  commitEdit(label: string, options?: { detail?: string }): Promise<void>;
}

export interface CatalogPhotoLike {
  id: string;
  filename?: string;
  exif: { colorTemperature?: number };
}

export interface OverlayRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DevelopOverlayState {
  /** Where the displayed pixels sit; the visible window when zoomed. */
  rect: OverlayRect | null;
  /** Where the full image sits; extends past the frame when zoomed. Null until
   *  the first layout. */
  imageRect: OverlayRect | null;
  nonce: number;
}

export type GlslType = "float" | "int" | "bool" | "vec2" | "vec3" | "vec4" | "sampler2D";

export interface UniformDeclaration {
  key: string;
  glslType: GlslType;
  default: number | number[] | boolean;
  range?: { min: number; max: number; step?: number };
  label?: string;
}

export type ProcessingPhase =
  | "geometry"
  | "decode"
  | "noise-reduction"
  | "scene-linear"
  | "tone-map"
  | "display-adjust"
  | "effects"
  | "output-encode";

/** The values a processing stage receives and hands back. */
export interface StageSpace {
  /** "linear": proportional to light. "perceptual": the sRGB curve extended both
   *  ways (sign kept, no ceiling), so display-style maths still sees what lies
   *  beyond [0, 1]. */
  encoding: "linear" | "perceptual";
  /** Default "rec709", the core's working primaries. */
  primaries?: "rec709" | "rec2020";
}

export interface ProcessingStageContribution {
  id: string;
  name: string;
  phase: ProcessingPhase;
  priority?: number;
  glsl: string;
  helpers?: string;
  uniforms: UniformDeclaration[];
  presetScope?: "global" | "per-image";
  /** Opt into full-information values. Omitted, a display-domain stage is handed
   *  `c` clipped to [0, 1] on process version 2, the clip written ahead of its
   *  block and outside its own gate. Hosts before process versions ignore it. */
  space?: StageSpace;
  /** When the stage changes nothing: uniform key → value. While every listed
   *  uniform holds its value, the live Develop view leaves the stage out of a
   *  process version 2 or later photo's program. Needs Safelight 3.2.1. */
  dormantWhen?: Readonly<Record<string, number | number[] | boolean>>;
}

/** PanelContribution.switch: the param that turns the panel's effect on. */
export interface PanelSwitchContribution {
  /** The qualified param ("<stageId>.<key>"): on from 0.5 up, written as 1 or 0. Needs Safelight 3.2.10. */
  param: string;
}

export interface PanelContribution {
  id: string;
  title: string;
  component: ComponentType;
  defaultDock?: {
    module: "library" | "develop";
    direction: "left" | "right" | "bottom";
    order?: number;
    width?: number;
    height?: number;
  };
  /** The modules the panel may be docked in; omitted, every module (Safelight 3.2.8). */
  modules?: readonly string[];
  onReset?: () => void;
  /** The panel header's on/off switch, writing `param` as one undo step. Needs Safelight 3.2.10. */
  switch?: PanelSwitchContribution;
}

export interface SlotContribution {
  id: string;
  slot: "develop-canvas-overlay" | "develop-toolbar" | "library-toolbar" | "library-subbar";
  component: ComponentType;
  order?: number;
}

export interface SliderProps {
  label: string;
  value: number;
  onChange(value: number): void;
  onCommit?(): void;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  hideValue?: boolean;
  compact?: boolean;
  trackBackground?: string;
}

export interface ButtonProps {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  active?: boolean;
  full?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?(): void;
  children?: ReactNode;
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange(value: string): void;
  options?: SelectOption[];
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
}

export interface SegmentedOption {
  value: string;
  label: ReactNode;
  title?: string;
}

export interface SegmentedControlProps {
  value: string;
  onChange(value: string): void;
  options: SegmentedOption[];
  size?: "sm" | "md";
}

export interface SectionProps {
  title: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
}

export interface BadgeProps {
  children?: ReactNode;
}

export interface PanelProps {
  /** Where whether it is open is kept; the title when left out (Safelight 3.2.11). */
  id?: string;
  title: string;
  defaultOpen?: boolean;
  children?: ReactNode;
}

export interface RowProps {
  children?: ReactNode;
  gap?: number;
  align?: CSSProperties["alignItems"];
  justify?: CSSProperties["justifyContent"];
  wrap?: boolean;
  style?: CSSProperties;
}

export interface StackProps {
  children?: ReactNode;
  gap?: number;
  style?: CSSProperties;
}

export interface ToggleProps {
  checked: boolean;
  onChange(checked: boolean): void;
  label?: ReactNode;
  ariaLabel?: string;
}

export type SettingsField = {
  key: string;
  label: string;
  hint?: string;
  type: "number";
  default: number;
  min?: number;
  max?: number;
  step?: number;
};

export interface SettingsContribution {
  title?: string;
  fields: SettingsField[];
  keywords?: string[];
}

export type ExportProcessorField =
  | { key: string; label: string; hint?: string; type: "number"; default: number; min?: number; max?: number; step?: number }
  | { key: string; label: string; hint?: string; type: "select"; default: string; options: { value: string; label: string }[] };

/** What a processor is told about the export it runs in. */
export interface ExportProcessorContext {
  /** The export's long-edge setting in pixels, null for original size. It caps
   *  the source before the crop, so a cropped photo is delivered smaller than
   *  this. Rendering the photo again through renderPhotos with the same
   *  longEdge gets the delivered file's pixel grid to within a pixel. */
  longEdge: number | null;
  /** The settings the export runs with. Needs Safelight 3.2.0; older builds
   *  leave it out. */
  settings?: Readonly<ExportSettingsPatch>;
}

export interface ExportProcessorContribution {
  id: string;
  label: string;
  settings?: ExportProcessorField[];
  process(
    blob: Blob,
    photo: CatalogPhotoLike,
    settings: Record<string, unknown>,
    context: ExportProcessorContext,
  ): Promise<Blob>;
}

export interface EditSnapshotLike {
  params: DevelopParams;
  paramBag?: Record<string, unknown>;
}

export interface EditStateLike {
  photoId: string;
  stack: EditSnapshotLike[];
  currentIndex: number;
}

export interface RenderedPhotoLike {
  blob: Blob | null;
  width: number;
  height: number;
  /** Why there is no image, worded for the user, where that is known. Needs
   *  Safelight 3.3.1. */
  failure?: string;
  /** What the image was made from, when that isn't the original in full:
   *  "preview", "decoder", "smaller" or a word a later Safelight adds. Needs
   *  Safelight 3.3.1. */
  standIn?: string;
}

export interface ExportSettingsPatch {
  format?: "image/jpeg" | "image/png" | "image/webp" | "image/tiff";
  quality?: number;
  longEdge?: number | null;
  colorSpace?: "srgb" | "display-p3" | "adobe-rgb" | "prophoto-rgb";
  sharpenAmount?: number;
  sharpenRadius?: number;
  pngBitDepth?: 8 | 16;
  includeMetadata?: boolean;
  includeLocation?: boolean;
}

export interface UiKit {
  Button: ComponentType<ButtonProps>;
  Select: ComponentType<SelectProps>;
  SegmentedControl: ComponentType<SegmentedControlProps>;
  Section: ComponentType<SectionProps>;
  Row: ComponentType<RowProps>;
  Stack: ComponentType<StackProps>;
  Toggle: ComponentType<ToggleProps>;
  /** A small 9px pill (11px under Larger text). */
  Badge: ComponentType<BadgeProps>;
  tokens: Readonly<Record<string, string>>;
  /** Tell the person something without stopping them: a bar in the app's
   *  bottom stack, under your extension's name, with a × to dismiss.
   *  `info` and `success` go by themselves after a few seconds; `warning`
   *  and `error` stay; a notice with `progress` (0..1) stays while the run
   *  is under way. `update` changes it in place, `close` takes it down, and
   *  core takes it down when your extension stops. Needs Safelight 3.2.7. */
  notify(notice: string | NoticeOptions): NoticeHandle;
}

export type NoticeTone = "info" | "success" | "warning" | "error";

export interface NoticeOptions {
  message: string;
  /** info and success go by themselves; warning and error stay until dismissed. */
  tone?: NoticeTone;
  /** 0..1 while a run is under way, which keeps the notice up; null for none. */
  progress?: number | null;
}

export interface NoticeHandle {
  update(next: Partial<NoticeOptions>): void;
  close(): void;
}

export interface SafelightAPI {
  version: 1;
  extensionId: string;
  /** The URL of one of your own files, `path` from your folder (the one
   *  safelight.json is in, e.g. "dist/runtime.wasm"), cache-busted by your
   *  version: for a worker, a WebAssembly binary or a model your bundle loads.
   *  import.meta.url is undefined in an extension's module, and the same URL
   *  serves a Developer Tools dev-folder copy. Needs Safelight 3.2.7. */
  assetUrl(path: string): string;
  react: typeof import("react");
  registerProcessingStage(c: ProcessingStageContribution): void;
  unregisterProcessingStage(id: string): void;
  registerPanel(c: PanelContribution): void;
  registerSlot(c: SlotContribution): void;
  unregisterSlot(id: string): void;
  registerSettings(c: SettingsContribution): void;
  registerExportProcessor(c: ExportProcessorContribution): void;
  settings: {
    get<T>(key: string, fallback: T): T;
    set(key: string, value: unknown): void;
    onChange(cb: (key: string, value: unknown) => void): () => void;
  };
  /** This extension's translations: locales/<code>.json, keyed by the English
   *  text, read before activate. A key no file has shows as English, its
   *  placeholders filled. Registered text (titles, settings) is translated by
   *  Safelight under the same English keys. Needs Safelight 3.2.11. */
  i18n: {
    t(key: string, values?: Readonly<Record<string, string | number>>): string;
    useT(): (key: string, values?: Readonly<Record<string, string | number>>) => string;
    language(): string;
    useLanguage(): string;
    onChange(listener: (language: string) => void): () => void;
  };
  components: {
    Slider: ComponentType<SliderProps>;
    /** Inside a dock panel whose registered title matches, only the content,
     *  padded as core's panels are. */
    Panel: ComponentType<PanelProps>;
  };
  ui: UiKit;
  stores: {
    create<T>(init: StateCreator<T>): StoreApi<T>;
    useDevelopStore: StoreApi<DevelopStoreState>;
  };
  cursors: {
    resolve(token: string): string;
  };
  catalog: {
    getEditState(photoId: string): Promise<EditStateLike | null>;
  };
  export: {
    renderPhotos(
      photos: CatalogPhotoLike[],
      settings?: ExportSettingsPatch,
      onProgress?: (p: { done: number; total: number; filename: string }) => void,
      options?: { paramBag?: Record<string, unknown> },
    ): Promise<RenderedPhotoLike[]>;
  };
  develop: {
    useDevelopOverlay(): DevelopOverlayState;
    captureFrame(
      params: DevelopParams,
      options?: { asShown?: boolean; paramBag?: Record<string, unknown> },
    ): Promise<ImageBitmap>;
  };
}

export interface ExtensionModule {
  activate(api: SafelightAPI): void;
  deactivate?(): void;
}
