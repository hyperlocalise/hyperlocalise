/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import {
  contentEditorFileFamilyHasStrings,
  contentEditorMultilingualGallerySegments,
  isCatDocumentFileViewSegmentId,
  overlayCatDocumentFileViewSegment,
  isCatImageFileSegment,
  resolveCatFileViewCapabilities,
} from "./content-editor-file-view-capabilities";

describe("cat-file-view-capabilities", () => {
  it("enables file view for image paths", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "assets/hero.png",
    });

    expect(capabilities).toEqual({
      family: "image",
      viewerId: "image",
    });
  });

  it("enables file view for image_file content kind", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "CAT_ALL_FILES",
      contentKind: "image_file",
    });

    expect(capabilities.family).toBe("image");
    expect(capabilities.viewerId).toBe("image");
  });

  it("enables file view for video paths", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "assets/hero.mp4",
    });

    expect(capabilities).toEqual({
      family: "video",
      viewerId: "video",
    });
  });

  it("enables file view for video_file content kind", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "CAT_ALL_FILES",
      contentKind: "video_file",
    });

    expect(capabilities.family).toBe("video");
    expect(capabilities.viewerId).toBe("video");
  });

  it("offers file view for native PDF paths with block segments", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "docs/handbook.pdf",
    });

    expect(capabilities).toEqual({
      family: "pdf-segments",
      viewerId: "pdf",
    });
  });

  it("keeps segment-only views for provider PDF paths", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "docs/handbook.pdf",
      providerKind: "crowdin",
    });

    expect(capabilities).toEqual({
      family: "text",
      viewerId: null,
    });
  });

  it("keeps segment views for string resource files", () => {
    const capabilities = resolveCatFileViewCapabilities({
      sourcePath: "locales/en.json",
    });

    expect(capabilities).toEqual({
      family: "text",
      viewerId: null,
    });

    expect(resolveCatFileViewCapabilities({ sourcePath: "ios/Localizable.strings" })).toEqual(
      capabilities,
    );
    expect(resolveCatFileViewCapabilities({ sourcePath: "android/strings.xml" })).toEqual(
      capabilities,
    );
  });

  it("falls back to segment views for paths with no recognised format", () => {
    expect(resolveCatFileViewCapabilities({ sourcePath: "CAT_ALL_FILES" }).family).toBe("text");
    expect(resolveCatFileViewCapabilities({ sourcePath: "" }).family).toBe("text");
  });

  it("keeps keyless Office uploads on the stored-file viewers", () => {
    expect(
      resolveCatFileViewCapabilities({ sourcePath: "docs/brief.docx", contentKind: "office_file" }),
    ).toEqual({
      family: "office",
      viewerId: "docx",
    });
    expect(
      resolveCatFileViewCapabilities({ sourcePath: "sheets/rates.xls", contentKind: "office_file" })
        .viewerId,
    ).toBe("xlsx");
    expect(
      resolveCatFileViewCapabilities({ sourcePath: "decks/pitch.pptx", contentKind: "office_file" })
        .viewerId,
    ).toBe("pptx");
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "CAT_ALL_FILES",
        contentKind: "office_file",
      }).family,
    ).toBe("office");
  });

  it("opens segmented Word, PowerPoint, and legacy Excel files in segment views", () => {
    for (const [sourcePath, viewerId] of [
      ["docs/brief.docx", "docx"],
      ["decks/pitch.pptx", "pptx"],
      ["sheets/rates.xls", "xlsx"],
    ] as const) {
      expect(resolveCatFileViewCapabilities({ sourcePath })).toEqual({
        family: "office-segments",
        viewerId,
      });
    }
  });

  it("opens segmented Excel workbooks in segment views with a spreadsheet File view", () => {
    expect(resolveCatFileViewCapabilities({ sourcePath: "sheets/rates.xlsx" })).toEqual({
      family: "office-segments",
      viewerId: "xlsx",
    });
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "sheets/rates.xlsx",
        contentKind: "document",
      }),
    ).toEqual({
      family: "office-segments",
      viewerId: "xlsx",
    });
  });

  it("keeps keyless Excel uploads on the Office File view", () => {
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "sheets/rates.xlsx",
        contentKind: "office_file",
      }),
    ).toEqual({
      family: "office",
      viewerId: "xlsx",
    });
  });

  it("keeps provider Excel workbooks in string segment views", () => {
    expect(
      resolveCatFileViewCapabilities({ sourcePath: "sheets/rates.xlsx", providerKind: "crowdin" }),
    ).toEqual({
      family: "text",
      viewerId: null,
    });
  });

  it("defaults native html, markdown, mdx, and asciidoc to document view and also offers segment views", () => {
    expect(resolveCatFileViewCapabilities({ sourcePath: "pages/home.html" })).toEqual({
      family: "document",
      viewerId: "html",
    });
    expect(resolveCatFileViewCapabilities({ sourcePath: "pages/home.htm" }).viewerId).toBe("html");
    expect(resolveCatFileViewCapabilities({ sourcePath: "docs/intro.md" })).toEqual({
      family: "document",
      viewerId: "markdown",
    });
    expect(resolveCatFileViewCapabilities({ sourcePath: "docs/page.mdx" }).viewerId).toBe(
      "markdown",
    );
    expect(resolveCatFileViewCapabilities({ sourcePath: "docs/guide.adoc" })).toEqual({
      family: "document",
      viewerId: "markdown",
    });
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "CAT_ALL_FILES",
        contentKind: "document",
      }).family,
    ).toBe("document");
  });

  it("keeps Crowdin markdown in string segment view", () => {
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "docs/intro.md",
        providerKind: "crowdin",
      }),
    ).toEqual({
      family: "text",
      viewerId: null,
    });
    expect(
      resolveCatFileViewCapabilities({ sourcePath: "docs/page.mdx", providerKind: "crowdin" })
        .family,
    ).toBe("text");
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "guide.md",
        contentKind: "document",
        providerKind: "smartling",
      }).family,
    ).toBe("text");
    expect(
      resolveCatFileViewCapabilities({
        sourcePath: "pages/home.html",
        providerKind: "crowdin",
      }),
    ).toEqual({
      family: "text",
      viewerId: null,
    });
  });

  it("knows which families are edited as strings", () => {
    for (const family of ["text", "office-segments", "pdf-segments", "document"] as const) {
      expect(contentEditorFileFamilyHasStrings(family)).toBe(true);
    }
    for (const family of ["image", "video", "office"] as const) {
      expect(contentEditorFileFamilyHasStrings(family)).toBe(false);
    }
  });

  it("overlays native markdown file view onto the stored document, not the selected key", () => {
    const overlay = overlayCatDocumentFileViewSegment(
      {
        id: "key-uuid",
        key: "md.Heading[0]",
        sourceText: "Intro",
        targetText: "Intro FR",
        sourcePath: "docs/intro.md",
      },
      {
        sourcePath: "docs/intro.md",
        documentView: {
          externalStringId: "file_1",
          sourceAssetUrl: "/source.md",
          targetAssetUrl: "/target.md",
          imageVariantId: "variant_md",
        },
      },
    );

    expect(overlay).toMatchObject({
      id: "file_1",
      key: "docs/intro.md",
      sourceText: "docs/intro.md",
      contentKind: "document",
      sourceAssetUrl: "/source.md",
      targetAssetUrl: "/target.md",
      imageVariantId: "variant_md",
      targetText: "/target.md",
    });
    expect(isCatDocumentFileViewSegmentId(overlay.id, { externalStringId: "file_1" })).toBe(true);
    expect(isCatDocumentFileViewSegmentId("key-uuid", { externalStringId: "file_1" })).toBe(false);
  });

  it("overlays native HTML file view onto the stored document, not the selected key", () => {
    const overlay = overlayCatDocumentFileViewSegment(
      {
        id: "key-html",
        key: "html.p[0]",
        sourceText: "Hello",
        targetText: "Bonjour",
        sourcePath: "pages/home.html",
      },
      {
        sourcePath: "pages/home.html",
        documentView: {
          externalStringId: "file_html",
          sourceAssetUrl: "/source.html",
          targetAssetUrl: "/target.html",
          imageVariantId: "variant_html",
        },
      },
    );

    expect(overlay).toMatchObject({
      id: "file_html",
      key: "pages/home.html",
      contentKind: "document",
      sourceAssetUrl: "/source.html",
      targetAssetUrl: "/target.html",
    });
  });

  it("keeps an already file-backed document segment unchanged", () => {
    const segment = {
      id: "file_1",
      key: "docs/intro.md",
      sourceText: "docs/intro.md",
      contentKind: "document" as const,
      sourceAssetUrl: "/source.md",
    };

    expect(
      overlayCatDocumentFileViewSegment(segment, {
        sourcePath: "docs/intro.md",
        documentView: {
          externalStringId: "ignored",
          sourceAssetUrl: "/other.md",
        },
      }),
    ).toEqual(segment);
  });

  it("keeps the multilingual gallery on the selected image file in a mixed queue", () => {
    const hero = {
      id: "hero",
      sourcePath: "marketing/hero.png",
      contentKind: "image_file" as const,
    };
    const copy = { id: "copy", sourcePath: "locales/en.json", contentKind: "text" as const };
    const video = {
      id: "promo",
      sourcePath: "marketing/promo.mp4",
      contentKind: "video_file" as const,
    };
    const banner = {
      id: "banner",
      sourcePath: "marketing/banner.png",
      contentKind: "image_file" as const,
    };

    expect(isCatImageFileSegment(hero)).toBe(true);
    expect(isCatImageFileSegment(copy)).toBe(false);
    expect(contentEditorMultilingualGallerySegments([hero, copy, video, banner], hero)).toEqual([
      hero,
    ]);
    expect(contentEditorMultilingualGallerySegments([hero, copy, video, banner], copy)).toEqual([]);
    expect(contentEditorMultilingualGallerySegments([hero, copy], null)).toEqual([]);

    const heroAlt = { ...hero, id: "hero-alt" };
    expect(contentEditorMultilingualGallerySegments([hero, heroAlt, copy], hero)).toEqual([
      hero,
      heroAlt,
    ]);
  });
});
