import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { beforeAll, describe, expect, it } from "vitest";
import manifest from "../safelight.json";

let readme = "";
beforeAll(async () => {
  readme = new TextDecoder().decode(await readFile(fileURLToPath(new URL("../README.md", import.meta.url))));
});

describe("README", () => {
  it("asks for the Safelight version the manifest needs", () => {
    expect(readme).toContain(`## Requirements\n\nSafelight ${manifest.minAppVersion} or later.`);
  });

  it("names nothing older than the manifest's Safelight as a separate case", () => {
    expect(readme).not.toMatch(/earlier versions/i);
    expect(readme).not.toMatch(/Safelight 3\.[01]\.\d/);
  });

  it("calls the panel by the name its dock header shows", () => {
    expect(readme).not.toMatch(/\*\*HDR\*\* panel|the HDR panel/);
    expect(readme).toMatch(/\*\*HDR Editing\*\* panel/);
  });

  it("uses the labels the panel and the Export panel show", () => {
    expect(readme).not.toMatch(/says why when it can't run/);
    expect(readme).not.toMatch(/\*\*Ultra HDR JPEG\*\*/);
    expect(readme).toMatch(/\*\*Protection\*\*/);
  });
});
