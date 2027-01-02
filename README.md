# HDR Editing for Safelight

A [Safelight](https://github.com/anthonyreimche/SafeLight) extension for HDR: highlights
brighter than SDR white, from your edit. Turn on **HDR** for a photo and the highlights
your SDR edit had to squeeze below white get room above it, up to a headroom you choose.
Your edit is still the SDR version, so every Safelight tool works as before and HDR off
is exactly the photo you had.

![With HDR on, Visualize HDR colours the parts of a sunrise that go above white, and Headroom takes them further.](media/clip-visualize.webp)

## What it does

- **HDR** switch per photo, in the **HDR Editing** panel. Needs the current processing:
  a photo edited before process versions shows an *Older processing* badge; use
  *Update processing* in the Develop status bar.
- **Headroom** (+0.5…+4 stops): how far above SDR white the brightest highlights go.
  **Start**: where the lift begins, in stops below SDR white. **Roll-off**: how many
  stops above the start it takes to reach 80 % of the headroom. **Protection**
  (highlight protection): keeps highlights your edit deliberately darkened from being lifted.
- **HDR histogram**: the HDR version's brightness in stops, SDR range and HDR range.
- **HDR preview**: on an HDR display (Windows with HDR on, macOS), shows the HDR version
  live over the Develop view. Set **Preferences ▸ Extensions ▸ HDR Editing ▸ Display
  headroom** to what your display can show. It needs WebGPU. Where it
  can't run, a badge takes the switch's place and names why; hover it for the details.
- **Visualize HDR**: on any display, paints the image by how far it goes above SDR white:
  blue (0–1 stop), green (1–2), yellow (2–3), red (3–4); SDR areas show as dimmed grey.
- **Export ▸ HDR ▸ HDR output**:
  - **Ultra HDR** (export format JPEG): a normal JPEG every app can open, with a
    gain map that viewers which read Ultra HDR or ISO 21496-1 gain maps (Chrome and
    Android among them) use to show it in HDR. Both Adobe (hdrgm) and ISO 21496-1
    metadata are written; the gain map is stored at the image's size (a viewer scales
    a gain map of another size to the image, as the format allows).
  - **HDR AVIF** (export format JPEG, PNG or WebP; the file becomes .avif): a 10-bit
    PQ / Rec.2020 AVIF, at the **AVIF quality** you set. It is built from a lossless
    render, so a low JPEG quality doesn't show in it. It has the
    export's output sharpening and size, and carries the exported file's Exif metadata (location only if
    you included it). The export's colour space doesn't apply: the file is always
    Rec.2020 PQ, made from sRGB colour. XMP and other metadata aren't carried. Building it
    takes several seconds for a typical photo and longer for a large one at full size, in
    a background worker, so Safelight stays as responsive as during any other export.
    A photo that can't get HDR is exported as it is, and a notice in the corner of the
    window lists those photos and why. The notice also names a photo whose HDR file
    wasn't made from the whole original, such as a RAW Safelight can't open yet, which
    is exported from the camera's preview.
    Its colour description is written in both the file's colour box and the AV1 stream;
    it is checked in Chromium.

  Photos with HDR off export as normal.

## How it works

The HDR version is your SDR edit with a per-pixel lift in stops, computed from the
scene's brightness before Safelight's default highlight roll-off compressed it
(Highlights and every other edit still shape it). That lift is exactly what a gain map
stores, so the preview, Visualize HDR, the histogram and both export formats all come
from the same SDR frame and gain map. Brightness only: colours keep their hue.

## Notes

- The preview needs an HDR display and WebGPU; HDR on Linux desktops is limited.
- HDR AVIF needs the extension installed (not loaded from a Developer Tools dev folder),
  because its 3.5 MB encoder and the worker that runs it load from the extension's
  folder on first use.
- Display headroom can't be read from the system, so it's a preference.
- With HDR output off, exports are untouched.
- Export add-ons run in the order their sections appear in the Export panel. One below
  HDR that re-encodes the file (a watermark, for example) drops the gain map or the HDR
  AVIF, so turn it off for HDR exports.

## Languages

From 1.2.0, on Safelight 3.2.11 or newer, the panel, Preferences ▸ HDR Editing, the Export panel's HDR section and its notices follow Safelight's language: English, French, German, Simplified Chinese and Traditional Chinese. The translations are in `locales/`, keyed by the English text. Undo's step names stay in English, because they are saved with the edit, and so does the message of an export fault, which is logged as it is raised.

## Requirements

Safelight 3.2.11 or later.

## Licence

MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
