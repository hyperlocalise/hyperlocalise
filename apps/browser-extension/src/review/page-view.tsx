import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { placeResources } from "../capture/page-capture";
import type { Capture } from "../capture/types";
import { ID_ATTRIBUTE, type BuiltPage } from "../page/build-page";
import type { BundleFile } from "../page/resources";

const PADDING = 48;
const HIGHLIGHT_CSS =
  "[data-hl-node]{outline:2px solid #16a34a!important;outline-offset:1px!important}" +
  "[data-hl-selected]{outline:3px solid #2747d9!important;outline-offset:2px!important}" +
  "*{cursor:pointer!important}";

export type PickedElement = {
  id: number;
  /** Resources drawn in it, whether by an attribute or a style. */
  tokens: string[];
  parentId: number | null;
};

/**
 * Shows the page exactly as it will be sent. The frame runs no scripts, and the extension's
 * policy lets it load nothing but the object URLs made here.
 */
export function PageView({
  capture,
  page,
  resources,
  selected,
  onPick,
}: {
  capture: Capture;
  page: BuiltPage;
  resources: readonly BundleFile[];
  selected: number | null;
  onPick: (element: PickedElement | null) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const scrolled = useRef({ x: 0, y: 0 });
  const [width, setWidth] = useState(0);
  const { viewport } = capture.measure;

  useEffect(() => {
    const element = holder.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth - PADDING));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { html, urls } = useMemo(() => previewDocument(page, resources), [page, resources]);
  useEffect(() => () => urls.forEach((_, url) => URL.revokeObjectURL(url)), [urls]);

  const markSelected = () => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    for (const element of doc.querySelectorAll("[data-hl-selected]")) {
      element.removeAttribute("data-hl-selected");
    }
    if (selected !== null) {
      doc.querySelector(`[${ID_ATTRIBUTE}="${selected}"]`)?.setAttribute("data-hl-selected", "");
    }
  };
  useEffect(markSelected, [selected, html]);

  const onLoad = () => {
    const view = frame.current?.contentWindow;
    const doc = frame.current?.contentDocument;
    if (!view || !doc) return;
    view.scrollTo(scrolled.current.x, scrolled.current.y);
    doc.addEventListener("scroll", () => {
      scrolled.current = { x: view.scrollX, y: view.scrollY };
    });
    doc.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        onPick(pickedFrom(event.composedPath()[0] as Element, view, urls));
      },
      { capture: true },
    );
    markSelected();
  };

  const scale = width > 0 ? Math.min(1, width / viewport.width) : 1;
  return (
    <div class="stage-view" ref={holder}>
      <div
        class="paper"
        style={{
          width: `${viewport.width * scale + 2}px`,
          height: `${viewport.height * scale + 2}px`,
        }}
      >
        <iframe
          ref={frame}
          title="Captured page"
          sandbox="allow-same-origin"
          srcdoc={html}
          onLoad={onLoad}
          style={{
            width: `${viewport.width}px`,
            height: `${viewport.height}px`,
            transform: `scale(${scale})`,
          }}
        />
      </div>
    </div>
  );
}

function pickedFrom(
  target: Element,
  view: Window,
  urls: Map<string, string>,
): PickedElement | null {
  const element = target.closest(`[${ID_ATTRIBUTE}]`);
  if (!element) return null;
  const tokens = new Set<string>();
  for (const part of [element, ...element.querySelectorAll("*")]) {
    const drawn = [
      part.getAttribute("src"),
      part.getAttribute("srcset"),
      part.getAttribute("href"),
      ...["", "::before", "::after"].map(
        (pseudo) => view.getComputedStyle(part, pseudo).backgroundImage,
      ),
    ].join(" ");
    for (const [url, token] of urls) if (token && drawn.includes(url)) tokens.add(token);
  }
  const parent = element.parentElement?.closest(`[${ID_ATTRIBUTE}]`);
  return {
    id: Number(element.getAttribute(ID_ATTRIBUTE)),
    tokens: [...tokens],
    parentId: parent ? Number(parent.getAttribute(ID_ATTRIBUTE)) : null,
  };
}

/** The page with an object URL in place of each file. `urls` says which resource each one is. */
function previewDocument(page: BuiltPage, resources: readonly BundleFile[]) {
  const urls = new Map<string, string>();
  const used = new Set(page.tokens);
  const places: Record<string, { path: string; density: number }> = {};
  for (const { token, bytes, density } of resources) {
    if (!used.has(token)) continue;
    const path = URL.createObjectURL(new Blob([bytes]));
    urls.set(path, token);
    places[token] = { path, density };
  }
  const files = placeResources(page.files, places);
  let html = files["index.html"] ?? "";
  for (const [name, css] of Object.entries(files)) {
    if (name === "index.html") continue;
    const url = URL.createObjectURL(new Blob([css], { type: "text/css" }));
    urls.set(url, "");
    html = html.replaceAll(`"${name}"`, `"${url}"`);
  }
  html = html.replace("</head>", `<style>${HIGHLIGHT_CSS}</style></head>`);
  return { html, urls };
}
