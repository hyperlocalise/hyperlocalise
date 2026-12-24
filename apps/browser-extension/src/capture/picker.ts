import { nameHintsOf } from "./names";
import type { Box, NameHints } from "./types";

export type Picked = { box: Box; nameHints: NameHints | null };

const MIN_AREA_SIDE = 8;
const ACCENT = "#2747d9";

/**
 * Lets the person drag an area or click one element. Resolves with its place on the page, or
 * null when they press Escape. The overlay sits in a closed shadow root and is gone, and the
 * page painted without it, before this resolves.
 */
export function pickOnPage(
  kind: "area" | "element",
  doc: Document = document,
): Promise<Picked | null> {
  const view = doc.defaultView ?? window;
  const host = doc.createElement("div");
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;cursor:crosshair;";
  const root = host.attachShadow({ mode: "closed" });
  const frame = doc.createElement("div");
  frame.style.cssText = `position:fixed;display:none;box-sizing:border-box;border:2px solid ${ACCENT};background:rgb(39 71 217 / 0.12);pointer-events:none;`;
  const hint = doc.createElement("div");
  hint.setAttribute("role", "status");
  hint.textContent =
    kind === "area"
      ? "Drag over the part to capture. Press Esc to cancel."
      : "Click the part to capture. Press Esc to cancel.";
  hint.style.cssText =
    "position:fixed;top:16px;left:50%;transform:translateX(-50%);padding:8px 12px;border-radius:8px;background:#1f1f1f;color:#fff;font:14px/20px system-ui,sans-serif;pointer-events:none;";
  root.append(frame, hint);
  doc.documentElement.append(host);

  return new Promise((resolve) => {
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    let start: { x: number; y: number } | null = null;

    const show = (rect: { x: number; y: number; width: number; height: number }) => {
      frame.style.display = "block";
      frame.style.left = `${rect.x}px`;
      frame.style.top = `${rect.y}px`;
      frame.style.width = `${rect.width}px`;
      frame.style.height = `${rect.height}px`;
    };
    const elementAt = (event: MouseEvent) =>
      doc
        .elementsFromPoint(event.clientX, event.clientY)
        .find((element) => element !== host && element !== doc.documentElement) ?? null;
    const areaTo = (from: { x: number; y: number }, event: MouseEvent) => ({
      x: Math.min(from.x, event.clientX),
      y: Math.min(from.y, event.clientY),
      width: Math.abs(event.clientX - from.x),
      height: Math.abs(event.clientY - from.y),
    });
    const finish = (picked: Picked | null) => {
      listeners.abort();
      host.remove();
      // Two frames: one to lay out without the overlay and one to paint.
      view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve(picked)));
    };
    const onPage = (rect: { x: number; y: number; width: number; height: number }): Box => ({
      x: rect.x + view.scrollX,
      y: rect.y + view.scrollY,
      width: rect.width,
      height: rect.height,
    });

    doc.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        finish(null);
      },
      options,
    );
    host.addEventListener(
      "mousedown",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        start = { x: event.clientX, y: event.clientY };
      },
      options,
    );
    host.addEventListener(
      "mousemove",
      (event) => {
        event.stopPropagation();
        if (kind === "area") {
          if (start) show(areaTo(start, event));
          return;
        }
        const element = elementAt(event);
        if (element) show(element.getBoundingClientRect());
      },
      options,
    );
    host.addEventListener(
      "mouseup",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (kind === "element") {
          const element = elementAt(event);
          if (element) {
            finish({
              box: onPage(element.getBoundingClientRect()),
              nameHints: nameHintsOf(element),
            });
          }
          return;
        }
        if (!start) return;
        const area = areaTo(start, event);
        start = null;
        if (area.width < MIN_AREA_SIDE || area.height < MIN_AREA_SIDE) {
          frame.style.display = "none";
          return;
        }
        finish({ box: onPage(area), nameHints: null });
      },
      options,
    );
  });
}
