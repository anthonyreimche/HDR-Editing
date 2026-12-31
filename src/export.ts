// The Export panel's "HDR" section. For a photo with HDR on (current
// processing), the processor renders the gain map through
// api.export.renderPhotos with GAIN_MAP_PATCH (that nested render runs no
// processors), then either wraps the core's SDR JPEG and the gain map into an
// Ultra HDR JPEG, or has the AVIF worker rebuild the HDR rendition from the
// core's file and the gain map into a PQ Rec.2020 AVIF (avif-worker-client.ts).
// Anything that goes wrong for a photo falls back to the core's SDR file; the
// batch goes on. The fallback is logged and shown to the user in a notice, as
// the file that comes out looks like any other export.
//
// The gain map is rendered at the export's own long-edge setting, not the size
// of the file the core delivered: the setting caps the source before the crop,
// so the delivered size of a cropped photo is not a long edge that reproduces
// the same pixel grid. The two come out within a pixel of each other.
//
// The file the core delivered has been through the export's encoder, and a
// JPEG at a low quality carries its artifacts into an AVIF built from it. So
// when the processor is told the export's settings (Safelight 3.2.0), the AVIF's
// base image is a lossless render with those settings instead: the size and
// output sharpening are the export's, and the colour space is sRGB, which is
// what the HDR rendition is derived from (pq.ts). A core that doesn't pass the
// settings gets the delivered file, read back as sRGB.
//  - Metadata comes from the delivered file either way: its Exif block is what
//    the user chose to ship, GPS included or not, and goes into the AVIF
//    (avif-exif.ts). XMP and other metadata are not carried.
//  - Colour space doesn't carry: the AVIF is Rec.2020 PQ whatever the export
//    asked for.

import { patchNclx } from "./avif-box";
import { addExif } from "./avif-exif";
import { avifWorker } from "./avif-worker-client";
import { exifFromFile } from "./exif";
import { readbackBitmap, resizeFrame, type FrameSample } from "./frame";
import { encodeGreyJpeg } from "./jpeg-encode";
import { jpegSize } from "./jpeg";
import type { GainParams } from "./model";
import { GAIN_MAP_PATCH, isCurrentProcessing, readParams } from "./params";
import { checkGainMapSize } from "./pq";
import { api } from "./runtime";
import type {
  CatalogPhotoLike,
  ExportProcessorContext,
  ExportProcessorField,
  ExportSettingsPatch,
  NoticeHandle,
  NoticeOptions,
  RenderedPhotoLike,
} from "./safelight";
import { assembleUltraHdr } from "./ultrahdr";

export const GAIN_MAP_QUALITY = 90;

export interface Fallback {
  /** The photo's filename. */
  label: string;
  /** What happened to it, as a clause to follow the label. */
  problem: string;
}

/** api.i18n's `t`; the English, placeholders filled, where none is given. */
type Translate = (key: string, values?: Readonly<Record<string, string | number>>) => string;

const english: Translate = (key, values) =>
  key.replace(/\{(\w+)\}/g, (token, name: string) => (values?.[name] === undefined ? token : String(values[name])));

/** The problems this file reports, as the clauses `notify` is given. */
export const WITHOUT_HDR = "was exported without HDR: ";
export const WITHOUT_METADATA = "was exported without its metadata: the HDR AVIF couldn't take it";
/** An HDR file that wasn't made from the whole photo, by what Safelight says its
 *  renders were made from instead (RenderedPhotoLike.standIn). */
export const HDR_FROM: Readonly<Record<string, string>> = {
  preview: "was exported in HDR from the camera's preview: Safelight can't open the RAW yet",
  decoder: "was exported in HDR with a backup decoder: the usual one failed, so colours and detail may differ",
  smaller: "was exported in HDR smaller than asked: the whole photo is too large for this computer",
  incomplete: "was exported in HDR from what could be read: the file is cut short on disk",
};
export const HDR_FROM_LESS = "was exported in HDR, but not from the whole photo";
export const NEEDS_JPEG = "Ultra HDR needs the JPEG export format";
export const NEEDS_RASTER = "HDR AVIF needs the JPEG, PNG or WebP export format";

/** One photo's sentence in the notice. A reason other than the export format
 *  is a fault's own message, shown as it was raised. */
function describeFallback({ label, problem }: Fallback, t: Translate): string {
  if (problem === WITHOUT_METADATA || problem === HDR_FROM_LESS || Object.values(HDR_FROM).includes(problem)) {
    return t(`{name} ${problem}`, { name: label });
  }
  if (!problem.startsWith(WITHOUT_HDR)) return `${label} ${problem}`;
  const reason = problem.slice(WITHOUT_HDR.length);
  const shown = reason === NEEDS_JPEG || reason === NEEDS_RASTER ? t(reason) : reason;
  return t("{name} was exported without HDR: {reason}", { name: label, reason: shown });
}

/** The notice for `entries`, through `t`. An export's tally is always of two
 *  or more photos, so its count needs no singular. */
export function describeFallbacks(entries: Fallback[], t: Translate = english): string {
  const [first] = entries;
  if (entries.length === 1) return describeFallback(first, t);
  return t("{count} photos didn't export as asked. First: {first}", { count: entries.length, first: describeFallback(first, t) });
}

/** An export starts a new tally once this long has passed since the last
 *  photo fell back. */
const SAME_EXPORT_MS = 5 * 60_000;

export interface FallbackBoard {
  add(label: string, problem: string): void;
  clear(): void;
}

/** Collects the photos that fell short during one export and shows the tally
 *  after each one. The processor is told about one photo at a time and not
 *  when an export begins, so a gap in time separates exports. Each tally is a
 *  new notice: one the user dismissed can't be updated. */
export function createFallbackBoard(
  notify: (notice: NoticeOptions) => NoticeHandle,
  now: () => number = Date.now,
  translate: Translate = english,
): FallbackBoard {
  let entries: Fallback[] = [];
  let last = 0;
  let shown: NoticeHandle | null = null;
  return {
    add(label, problem) {
      const t = now();
      if (t - last > SAME_EXPORT_MS) entries = [];
      last = t;
      entries.push({ label, problem });
      shown?.close();
      shown = notify({ message: describeFallbacks(entries, translate), tone: "warning" });
    },
    clear() {
      entries = [];
      shown?.close();
      shown = null;
    },
  };
}

export const fallbackBoard = createFallbackBoard(
  (notice) => api().ui.notify(notice),
  Date.now,
  (key, values) => api().i18n.t(key, values),
);

const DEFAULT_AVIF_QUALITY = 80;

export const PROCESSOR_FIELDS: ExportProcessorField[] = [
  {
    key: "output",
    label: "HDR output",
    hint: "For photos with HDR on. Ultra HDR needs the JPEG format. HDR AVIF replaces a JPEG, PNG or WebP file with one built from it. It is always Rec.2020 PQ, so the colour space setting doesn't apply, and it carries the Exif metadata only. A photo that can't get HDR is exported as it is, and listed in a notice.",
    type: "select",
    default: "off",
    options: [
      { value: "off", label: "Off" },
      { value: "ultrahdr", label: "Ultra HDR" },
      { value: "avif", label: "HDR AVIF" },
    ],
  },
  { key: "avifQuality", label: "AVIF quality", hint: "HDR AVIF only.", type: "number", default: DEFAULT_AVIF_QUALITY, min: 1, max: 100, step: 1 },
];

/** One of Safelight's renders: its image, or why there is none, and what it was
 *  made from when that isn't the whole photo. */
export type Render = Pick<RenderedPhotoLike, "blob" | "failure" | "standIn">;

export interface ExportDeps {
  /** The photo's saved stage params and develop params, or null. */
  edit(photoId: string): Promise<{ bag: Record<string, unknown>; params: unknown } | null>;
  /** A lossless PNG of the photo's gain map at the export's long-edge setting
   *  (null: original size). */
  renderGainMap(photo: CatalogPhotoLike, longEdge: number | null): Promise<Render | null>;
  /** A lossless sRGB PNG of the photo with the export's settings (size,
   *  output sharpening), without metadata: the AVIF's SDR base image. */
  renderBase(photo: CatalogPhotoLike, settings: Readonly<ExportSettingsPatch>): Promise<Render | null>;
  /** A lossless PNG, read back without any colour conversion. */
  decode(png: Blob): Promise<FrameSample | null>;
  /** The file the core delivered, read back as sRGB. */
  decodeFile(file: Blob): Promise<FrameSample | null>;
  /** The HDR rendition of an SDR frame and its same-size gain map, as a PQ
   *  AVIF. The frames may come back emptied (their buffers transferred). */
  encodeAvif(sdr: FrameSample, gain: FrameSample, headroom: number, quality: number): Promise<Uint8Array>;
  warn(message: string): void;
  /** Tells the user what happened to a photo, as a clause that follows its name. */
  notify(photo: CatalogPhotoLike, problem: string): void;
}

/** TypeScript types a typed array by its buffer, and a Blob takes only
 *  ArrayBuffer-backed views; the encoders declare the wider type. The copy is
 *  one memcpy of a file already in memory. */
const blobOf = (bytes: Uint8Array, type: string): Blob => new Blob([new Uint8Array(bytes)], { type });

export function greyChannel(f: FrameSample): Uint8Array {
  const out = new Uint8Array(f.width * f.height);
  for (let i = 0; i < out.length; i++) out[i] = f.data[i * 4];
  return out;
}

/** The snapshot index a stored cursor resolves to, for a stack of `length >= 1`
 *  snapshots. This is the core's rule (src/catalog/history-cursor.ts), copied
 *  because an extension can't import core: Develop, Export and this processor
 *  must open the same snapshot of a damaged edit. A fraction truncates, an
 *  out-of-range number lands on the nearest end, and a value with no nearest
 *  end (NaN, or anything that is not a number) lands on the newest snapshot. */
export function historyCursor(currentIndex: unknown, length: number): number {
  const index = typeof currentIndex === "number" ? Math.trunc(currentIndex) : NaN;
  return Number.isNaN(index) ? length - 1 : Math.min(Math.max(index, 0), length - 1);
}

/** The quality field, which a preset or a hand-edited settings file can leave
 *  as a string or out of range: a number or numeric string, rounded and kept to
 *  1..100, and the default for anything else. */
function avifQuality(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return DEFAULT_AVIF_QUALITY;
  return Math.min(100, Math.max(1, Math.round(n)));
}

/** A render's pixels, and what they were made from. */
interface Source {
  frame: FrameSample;
  standIn?: string;
}

/** `render` read back; throws Safelight's reason for having no image, or
 *  `problem` when it gave none. */
async function readBack(render: Render | null, problem: string, deps: ExportDeps): Promise<Source> {
  const frame = render?.blob && (await deps.decode(render.blob));
  if (!frame) throw new Error(render?.failure ?? problem);
  return { frame, standIn: render.standIn };
}

const renderGainMap = async (photo: CatalogPhotoLike, longEdge: number | null, deps: ExportDeps): Promise<Source> =>
  readBack(await deps.renderGainMap(photo, longEdge), "the gain map didn't render", deps);

/** Tells the user of an HDR file made from less than the whole photo. */
function tellStandIn(photo: CatalogPhotoLike, standIn: string | undefined, deps: ExportDeps): void {
  if (standIn) deps.notify(photo, HDR_FROM[standIn] ?? HDR_FROM_LESS);
}

/** The file as it was exported, for a reason the user should hear: logged,
 *  shown, and handed back. */
function exportedWithoutHdr(blob: Blob, photo: CatalogPhotoLike, reason: string, deps: ExportDeps): Blob {
  deps.warn(`[hdr-editing] HDR export of ${photo.id} failed, exported without HDR: ${reason}`);
  deps.notify(photo, `${WITHOUT_HDR}${reason}`);
  return blob;
}

/** A gain map may be stored at another resolution than the image, and readers
 *  scale it up; another shape they can't. Compared by cross-multiplication, a
 *  pixel of rounding on each side of the map moves the difference by up to the
 *  sum of the image's two dimensions. That also covers the image itself being
 *  a pixel off, when the export and the nested render came from different
 *  decodes of the source. */
export function sameShape(map: { width: number; height: number }, image: { width: number; height: number }): boolean {
  return Math.abs(map.width * image.height - map.height * image.width) <= image.width + image.height;
}

async function ultraHdr(
  blob: Blob,
  photo: CatalogPhotoLike,
  p: GainParams,
  longEdge: number | null,
  deps: ExportDeps,
): Promise<Blob> {
  if (blob.type !== "image/jpeg") {
    return exportedWithoutHdr(blob, photo, NEEDS_JPEG, deps);
  }
  const sdr = new Uint8Array(await blob.arrayBuffer());
  const size = jpegSize(sdr);
  if (!size) throw new Error("the exported JPEG has no size");
  const { frame: gain, standIn } = await renderGainMap(photo, longEdge, deps);
  if (!sameShape(gain, size)) {
    throw new Error(`the gain map came out ${gain.width}×${gain.height}, not the shape of the ${size.width}×${size.height} image`);
  }
  const map = encodeGreyJpeg(greyChannel(gain), gain.width, gain.height, GAIN_MAP_QUALITY);
  const file = blobOf(assembleUltraHdr(sdr, map, p.headroom), "image/jpeg");
  tellStandIn(photo, standIn, deps);
  return file;
}

async function hdrAvif(
  blob: Blob,
  photo: CatalogPhotoLike,
  p: GainParams,
  quality: number,
  context: ExportProcessorContext,
  deps: ExportDeps,
): Promise<Blob> {
  if (blob.type !== "image/jpeg" && blob.type !== "image/png" && blob.type !== "image/webp") {
    return exportedWithoutHdr(blob, photo, NEEDS_RASTER, deps);
  }
  const base = await sdrBase(blob, photo, context, deps);
  const map = await renderGainMap(photo, context.longEdge, deps);
  const [sdr, gain] = [base.frame, map.frame];
  if (!sameShape(gain, sdr)) {
    throw new Error(`the gain map came out ${gain.width}×${gain.height}, not the shape of the ${sdr.width}×${sdr.height} image`);
  }
  const fitted = resizeFrame(gain, sdr.width, sdr.height);
  checkGainMapSize(sdr, fitted);
  const avif = await deps.encodeAvif(sdr, fitted, p.headroom, quality);
  if (!patchNclx(avif)) throw new Error("the AVIF has no colour box to mark as PQ");
  const file = blobOf(await withMetadata(avif, blob, photo, deps), "image/avif");
  tellStandIn(photo, base.standIn ?? map.standIn, deps);
  return file;
}

async function sdrBase(delivered: Blob, photo: CatalogPhotoLike, context: ExportProcessorContext, deps: ExportDeps): Promise<Source> {
  if (!context.settings) {
    const frame = await deps.decodeFile(delivered);
    if (!frame) throw new Error("the exported file didn't decode");
    return { frame };
  }
  return readBack(await deps.renderBase(photo, context.settings), "the base image didn't render", deps);
}

/** The AVIF with the Exif block of the file the core delivered, if it had one.
 *  An AVIF that can't take it is still the HDR file; the user is told. */
async function withMetadata(avif: Uint8Array, delivered: Blob, photo: CatalogPhotoLike, deps: ExportDeps): Promise<Uint8Array> {
  const tiff = exifFromFile(new Uint8Array(await delivered.arrayBuffer()));
  if (!tiff) return avif;
  const withExif = addExif(avif, tiff);
  if (withExif) return withExif;
  deps.warn(`[hdr-editing] the Exif metadata of ${photo.id} couldn't be added to its HDR AVIF.`);
  deps.notify(photo, WITHOUT_METADATA);
  return avif;
}

export async function processExport(
  blob: Blob,
  photo: CatalogPhotoLike,
  settings: Record<string, unknown>,
  context: ExportProcessorContext,
  deps: ExportDeps,
): Promise<Blob> {
  const output = settings.output;
  if (output !== "ultrahdr" && output !== "avif") return blob;
  try {
    const edit = await deps.edit(photo.id);
    if (!edit || !isCurrentProcessing(edit.params)) return blob;
    const p = readParams(edit.bag);
    if (!p.on) return blob;
    if (output === "ultrahdr") return await ultraHdr(blob, photo, p, context.longEdge, deps);
    return await hdrAvif(blob, photo, p, avifQuality(settings.avifQuality), context, deps);
  } catch (err) {
    return exportedWithoutHdr(blob, photo, err instanceof Error ? err.message : String(err), deps);
  }
}

export function liveExportDeps(): ExportDeps {
  const a = api();
  return {
    edit: async (photoId) => {
      const state = await a.catalog.getEditState(photoId);
      if (!state || state.stack.length === 0) return null;
      const snapshot = state.stack[historyCursor(state.currentIndex, state.stack.length)];
      return { bag: snapshot.paramBag ?? {}, params: snapshot.params };
    },
    // A gain map is a ratio image: it is rendered unsharpened, and in sRGB so
    // the export's colour space doesn't move its values.
    renderBase: async (photo, settings) => {
      const [out] = await a.export.renderPhotos([photo], {
        ...settings,
        format: "image/png",
        pngBitDepth: 8,
        colorSpace: "srgb",
        includeMetadata: false,
        includeLocation: false,
      });
      return out ?? null;
    },
    renderGainMap: async (photo, longEdge) => {
      const [out] = await a.export.renderPhotos(
        [photo],
        { format: "image/png", longEdge, colorSpace: "srgb", sharpenAmount: 0, includeMetadata: false },
        undefined,
        { paramBag: { ...GAIN_MAP_PATCH } },
      );
      return out ?? null;
    },
    decode: async (png) => {
      const bitmap = await createImageBitmap(png, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      try {
        return readbackBitmap(bitmap, Number.POSITIVE_INFINITY);
      } finally {
        bitmap.close();
      }
    },
    // Read as the colour-managed image the file is: a wide-gamut export comes
    // out as sRGB, which is what the HDR rendition is derived from.
    decodeFile: async (file) => {
      const bitmap = await createImageBitmap(file, { colorSpaceConversion: "default", premultiplyAlpha: "none" });
      try {
        return readbackBitmap(bitmap, Number.POSITIVE_INFINITY);
      } finally {
        bitmap.close();
      }
    },
    encodeAvif: (sdr, gain, headroom, quality) => avifWorker.encode(sdr, gain, headroom, quality),
    warn: (message) => console.warn(message),
    // The warning is already logged; a notice that can't be shown must not
    // cost the export its file.
    notify: (photo, problem) => {
      try {
        fallbackBoard.add(photo.filename ?? photo.id, problem);
      } catch (err) {
        console.warn(`[hdr-editing] couldn't show the export notice: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
  };
}
