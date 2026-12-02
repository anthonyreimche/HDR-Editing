import { describe, expect, it } from "vitest";
import { PROCESSOR_FIELDS } from "../src/export";

// The Export panel draws a select as a small SegmentedControl, three segments
// across the dock, and a number as a Slider with core's label column. Long
// labels wrap there; the values and keys are what presets keep.
describe("PROCESSOR_FIELDS", () => {
  it("labels the output choices short enough for one line each, keeping their values", () => {
    const output = PROCESSOR_FIELDS.find((f) => f.key === "output");
    if (output?.type !== "select") throw new Error("output is not a select");
    expect(output.options).toEqual([
      { value: "off", label: "Off" },
      { value: "ultrahdr", label: "Ultra HDR" },
      { value: "avif", label: "HDR AVIF" },
    ]);
  });

  it("gives the AVIF quality slider a label that fits core's label column", () => {
    const quality = PROCESSOR_FIELDS.find((f) => f.key === "avifQuality");
    expect(quality?.label).toBe("AVIF quality");
  });
});
