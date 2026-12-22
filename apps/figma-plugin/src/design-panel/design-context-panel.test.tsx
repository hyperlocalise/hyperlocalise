import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DesignContextPanel, type DesignContextPanelProps } from "./design-context-panel";
import type { SandboxToUiMessage, UiToSandboxMessage } from "../plugin-messages";
import { fixturePng, productCardSnapshot } from "../frame-preview.fixture";
import { readStoredZip } from "../zip-archive";

const keyId = "6f1c1f9e-8a7b-4c39-9d1f-3a8f2b1c0d11";
const matchedKey = {
  id: keyId,
  key: "checkout.title",
  sourcePath: "locales/en.json",
  sourceText: "Checkout",
  maxLength: 12,
};

type SandboxHandler = (message: UiToSandboxMessage) => SandboxToUiMessage | null;

function mockSandbox(handler: SandboxHandler) {
  const sent: UiToSandboxMessage[] = [];
  vi.spyOn(parent, "postMessage").mockImplementation((data: unknown) => {
    const message = (data as { pluginMessage: UiToSandboxMessage }).pluginMessage;
    sent.push(message);
    const reply = handler(message);
    if (reply) {
      queueMicrotask(() => {
        window.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: reply } }));
      });
    }
  });
  return sent;
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

/** jsdom's Blob has no arrayBuffer. */
function blobBytes(blob: Blob) {
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(new Uint8Array(reader.result as ArrayBuffer)));
    reader.addEventListener("error", () => reject(reader.error ?? new Error("unreadable")));
    reader.readAsArrayBuffer(blob);
  });
}

function renderPanel(overrides: Partial<DesignContextPanelProps> = {}) {
  const showToast = vi.fn();
  const props: DesignContextPanelProps = {
    appUrl: "http://localhost:3000",
    apiUrl: "http://localhost:8080",
    organizationSlug: "acme",
    auth: { connectionToken: "hl_figma_test" },
    project: { id: "proj_1", name: "App", sourceLocale: "en", targetLocales: ["fr-FR"] },
    pageId: "page-1",
    fileName: "Checkout flow",
    locale: "fr-FR",
    disabled: false,
    run: async (work) => {
      try {
        await work();
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "critical");
      }
    },
    showToast,
    openExternal: vi.fn(),
    ...overrides,
  };
  render(<DesignContextPanel {...props} />);
  return { showToast };
}

const textNode = {
  nodeId: "1:2",
  text: "Checkout",
  layerName: "Title",
  frameId: "1:1",
  frameName: "Checkout",
  link: null,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("DesignContextPanel", () => {
  it("matches layers to project keys and links unique matches", async () => {
    const sent = mockSandbox((message) => {
      if (message.type === "design-scan") {
        return {
          type: "design-scanned",
          nodes: [textNode],
          fileLink: null,
          figmaFileKey: null,
          previewing: 0,
        };
      }
      if (message.type === "design-link") {
        return { type: "design-linked", count: message.links.length };
      }
      return null;
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({
        matches: [
          { nodeId: "1:2", matchedBy: "source_text", key: matchedKey, candidates: [matchedKey] },
        ],
      }),
    );
    const { showToast } = renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Link to strings" }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith("Linked 1 new layer.", "positive");
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:3000/api/integrations/figma/keys/match",
    );
    expect(sent).toContainEqual({
      type: "design-link",
      links: [
        {
          nodeId: "1:2",
          link: { id: keyId, key: "checkout.title", sourcePath: "locales/en.json", maxLength: 12 },
        },
      ],
    });
  });

  it("asks for the Figma file link before syncing", async () => {
    mockSandbox((message) =>
      message.type === "design-scan"
        ? { type: "design-scanned", nodes: [], fileLink: null, figmaFileKey: null, previewing: 0 }
        : null,
    );
    const { showToast } = renderPanel();

    expect(screen.queryByPlaceholderText("https://www.figma.com/design/…")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send screenshots" }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        "Paste this file's link below (Share → Copy link), then sync again.",
        "critical",
      );
    });
    expect(screen.getByPlaceholderText("https://www.figma.com/design/…")).toBeTruthy();
  });

  it("syncs each frame with its Figma link", async () => {
    const frame = {
      nodeId: "1:1",
      name: "Checkout",
      bindings: [{ translationKeyId: keyId, marker: { left: 10, top: 10, width: 50, height: 5 } }],
    };
    mockSandbox((message) => {
      if (message.type === "design-scan") {
        return {
          type: "design-scanned",
          nodes: [],
          fileLink: "https://www.figma.com/design/AbCdEf123456/Checkout",
          figmaFileKey: null,
          previewing: 0,
        };
      }
      if (message.type === "design-file-link-set") {
        return { type: "design-file-link-saved" };
      }
      if (message.type === "design-frames") {
        return { type: "design-frames-read", frames: [frame], unframed: 0, previewing: 0 };
      }
      if (message.type === "design-export-frame") {
        return {
          type: "design-frame-exported",
          frame: { ...frame, contentType: "image/png", imageBase64: "iVBORw0KGgo=" },
        };
      }
      return null;
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({
        visualContext: {
          screenshotId: "s1",
          boundCount: 1,
          skippedCount: 0,
          replacedFrame: true,
        },
      }),
    );
    const { showToast } = renderPanel();

    await waitFor(() => {
      expect(screen.getByDisplayValue(/AbCdEf123456/)).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: "Send screenshots" }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        "Synced 1 frame for 1 keys. Linguists now see them in the editor.",
        "positive",
      );
    });
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      projectId: "proj_1",
      fileKey: "AbCdEf123456",
      nodeId: "1:1",
      figmaUrl: "https://www.figma.com/design/AbCdEf123456/Checkout-flow?node-id=1-1",
      contentType: "image/png",
    });
  });

  describe("Send HTML previews", () => {
    const previewsUrl = "http://localhost:8080/v1/figma/projects/proj_1/visual-context/previews";
    const stored = { captureId: "cap_1", revisionId: "rev_1", unresolved: [], warnings: [] };

    function mockFrames(names = ["Product card"], imageBytes = fixturePng()) {
      return mockSandbox((message) => {
        if (message.type === "design-scan") {
          return {
            type: "design-scanned",
            nodes: [],
            fileLink: null,
            figmaFileKey: "AbCdEf123456",
            previewing: 0,
          };
        }
        if (message.type === "design-frames") {
          return {
            type: "design-frames-read",
            frames: names.map((name, index) => ({ nodeId: `1:${index + 1}`, name, bindings: [] })),
            unframed: 0,
            previewing: 0,
          };
        }
        if (message.type === "design-export-preview") {
          const snapshot = productCardSnapshot();
          snapshot.issues = [
            { code: "unsupported_effect", nodeId: "1:2", layerName: "Card", geometry: false },
          ];
          return {
            type: "design-preview-exported",
            snapshot,
            screenshot: { path: "reference.png", bytes: fixturePng() },
            images: [{ path: "images/layer-1.png", bytes: imageBytes }],
          };
        }
        return null;
      });
    }

    async function send(overrides: Partial<DesignContextPanelProps> = {}, sent = mockFrames()) {
      const download = vi.fn();
      const openExternal = vi.fn();
      const { showToast } = renderPanel({ download, openExternal, ...overrides });
      await waitFor(() => {
        expect(sent.some((message) => message.type === "design-scan")).toBe(true);
      });
      const click = () =>
        fireEvent.click(screen.getByRole("button", { name: "Send HTML previews" }));
      click();
      await waitFor(() => expect(showToast).toHaveBeenCalled());
      return { download, openExternal, showToast, click };
    }

    it("sends the bundle with the plugin's credentials and reports its fidelity", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => jsonResponse({ preview: stored }, 201));
      const { download, showToast, click } = await send({
        auth: { accessToken: "hl_figma_at_test" },
      });

      expect(showToast).toHaveBeenCalledWith("Sent 1 preview to App. See the list below.", "warn");
      expect(download).not.toHaveBeenCalled();
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe(previewsUrl);
      expect(init?.headers).toEqual({
        "Content-Type": "application/zip",
        "X-Hyperlocalise-Access-Token": "hl_figma_at_test",
      });
      const entries = readStoredZip(await blobBytes(init?.body as Blob));
      const manifest = JSON.parse(
        new TextDecoder().decode(entries.find((entry) => entry.path === "manifest.json")!.bytes),
      ) as { locale: string; source: { screenId: string } };
      expect(manifest.locale).toBe("en");
      expect(manifest.source.screenId).toBe("figma:AbCdEf123456:1:1");
      expect(
        screen.getByText(
          /Product card: Approximate, 4 linked layers\. 1 layer with unsupported effects\./,
        ),
      ).toBeTruthy();

      // Sending again replaces the list instead of adding to it.
      click();
      await waitFor(() => expect(showToast).toHaveBeenCalledTimes(2));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(screen.getAllByText(/Product card: Approximate/)).toHaveLength(1);
    });

    it("lists strings it could not connect, with a link to Screenshots, and warnings", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(() =>
        jsonResponse({
          preview: {
            ...stored,
            unresolved: [
              { index: 2, key: "cart.add", sourcePath: null, reason: "ambiguous" },
              { index: 3, key: "cart.add", sourcePath: null, reason: "ambiguous" },
            ],
            warnings: [
              {
                code: "external_resource_removed",
                path: "index.html",
                message: "a URL was removed",
              },
            ],
          },
        }),
      );
      const { openExternal } = await send();

      expect(screen.getByText(/1 string is not connected: cart\.add\./)).toBeTruthy();
      expect(screen.getByText(/index\.html: a URL was removed/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Connect in Screenshots" }));
      expect(openExternal).toHaveBeenCalledWith(
        "http://localhost:3000/org/acme/projects/proj_1/screenshots",
      );
    });

    it("shows why a preview was refused and goes on with the next frame", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementationOnce(() =>
          jsonResponse(
            {
              error: "visual_context_bundle_invalid",
              message: "The preview bundle is not valid.",
              details: {
                problems: [{ code: "node_missing", path: "index.html", message: "n1 is missing" }],
              },
            },
            422,
          ),
        )
        .mockImplementation(() => jsonResponse({ preview: stored }, 201));
      const { download, showToast } = await send({}, mockFrames(["Card", "Cart"]));

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(showToast).toHaveBeenCalledWith(
        "Sent 1 preview to App. 1 preview was refused. See the list below.",
        "warn",
      );
      expect(screen.getByText(/index\.html: n1 is missing/)).toBeTruthy();
      expect(download).not.toHaveBeenCalled();
    });

    it("saves a preview over 25 MB instead of sending it", async () => {
      const fetchMock = vi.spyOn(globalThis, "fetch");
      const { download, showToast } = await send(
        {},
        mockFrames(["Product card"], new Uint8Array(25 * 1024 * 1024)),
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(download).toHaveBeenCalledTimes(1);
      expect(download.mock.calls[0]?.[0]).toBe("Product-card.hlpreview.zip");
      expect(showToast).toHaveBeenCalledWith(
        "Saved 1 file instead of sending. See the list below.",
        "warn",
      );
      expect(screen.getByText(/larger than 25 MB/)).toBeTruthy();
    });

    it("saves every preview when the project is not native, and asks only once", async () => {
      const fetchMock = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => jsonResponse({ error: "provider_cat_deferred" }, 501));
      const { download } = await send({}, mockFrames(["Card", "Cart"]));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(download).toHaveBeenCalledTimes(2);
    });

    it("keeps the frames already sent when the session expires", async () => {
      vi.spyOn(globalThis, "fetch")
        .mockImplementationOnce(() => jsonResponse({ preview: stored }, 201))
        .mockImplementation(() => jsonResponse({ error: "figma_access_token_invalid" }, 401));
      const errors: unknown[] = [];
      const showToast = vi.fn();
      await send(
        {
          showToast,
          run: async (work) => {
            await work().catch((error: unknown) => errors.push(error));
            showToast("done");
          },
        },
        mockFrames(["Card", "Cart"]),
      ).catch(() => undefined);

      // The app's run refreshes the token on this code.
      await waitFor(() =>
        expect(errors).toEqual([expect.objectContaining({ code: "figma_access_token_invalid" })]),
      );
      expect(screen.getByText(/^Card: Approximate/)).toBeTruthy();
      expect(screen.queryByText(/^Cart: Approximate/)).toBeNull();
    });
  });

  it("previews translations and reports layers that no longer fit", async () => {
    mockSandbox((message) => {
      if (message.type === "design-scan") {
        return {
          type: "design-scanned",
          nodes: [
            {
              ...textNode,
              link: { id: keyId, key: "checkout.title", sourcePath: null, maxLength: 12 },
            },
          ],
          fileLink: null,
          figmaFileKey: "AbCdEf123456",
          previewing: 0,
        };
      }
      if (message.type === "design-preview") {
        return {
          type: "design-previewed",
          applied: 1,
          missing: 0,
          issues: [
            {
              nodeId: "1:2",
              keyId,
              key: "checkout.title",
              overflow: true,
              overLimit: true,
              length: 18,
              maxLength: 12,
            },
          ],
        };
      }
      return null;
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      jsonResponse({
        translations: [
          {
            keyId,
            text: "Passer la commande",
            status: "approved",
            maxLength: 12,
            sourceText: "Checkout",
          },
        ],
      }),
    );
    const { showToast } = renderPanel();

    fireEvent.click(screen.getByRole("button", { name: /^Preview/ }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining("1 overflow its box"), "warn");
    });
    expect(screen.getByText("Select layers")).toBeTruthy();
    expect(screen.queryByPlaceholderText("https://www.figma.com/design/…")).toBeNull();
  });

  it("refuses to sync while a translation preview is on the canvas", async () => {
    mockSandbox((message) => {
      if (message.type === "design-scan") {
        return {
          type: "design-scanned",
          nodes: [],
          fileLink: null,
          figmaFileKey: "AbCdEf123456",
          previewing: 0,
        };
      }
      if (message.type === "design-frames") {
        return { type: "design-frames-read", frames: [], unframed: 0, previewing: 2 };
      }
      return null;
    });
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { showToast } = renderPanel();

    await waitFor(() => {
      expect(screen.queryByPlaceholderText("https://www.figma.com/design/…")).toBeNull();
    });
    fireEvent.click(screen.getByRole("button", { name: "Send screenshots" }));

    await waitFor(() => {
      expect(showToast).toHaveBeenCalledWith(
        "Restore source before syncing, so the editor shows the source design.",
        "critical",
      );
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Restore source" }).hasAttribute("disabled")).toBe(
      false,
    );
  });

  it("keeps Restore available for a preview left from an earlier session", async () => {
    mockSandbox((message) =>
      message.type === "design-scan"
        ? {
            type: "design-scanned",
            nodes: [],
            fileLink: null,
            figmaFileKey: "AbCdEf123456",
            previewing: 3,
          }
        : null,
    );
    renderPanel();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Restore source" }).hasAttribute("disabled")).toBe(
        false,
      );
    });
  });
});
