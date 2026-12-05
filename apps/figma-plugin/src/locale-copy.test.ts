import { describe, expect, it } from "vite-plus/test";

import { localeCopyPageName, parseLocaleCopyMarker } from "./locale-copy";

describe("locale copies", () => {
  it("names a copy after its original page and language", () => {
    expect(localeCopyPageName("Home", "German (de-DE)")).toBe("Home — German (de-DE)");
  });

  it("reads only well-formed copy markers", () => {
    expect(parseLocaleCopyMarker('{"sourcePageId":"0:1","locale":"de-DE"}')).toEqual({
      sourcePageId: "0:1",
      locale: "de-DE",
    });
    expect(parseLocaleCopyMarker("")).toBeNull();
    expect(parseLocaleCopyMarker("not json")).toBeNull();
    expect(parseLocaleCopyMarker('{"locale":"de-DE"}')).toBeNull();
  });
});
