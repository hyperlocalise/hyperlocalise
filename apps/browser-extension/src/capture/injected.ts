/**
 * Runs in the page's tab, in the extension's own isolated world: the page's scripts cannot see
 * or change it. Built as one classic script that leaves its functions on a global, because
 * `chrome.scripting` returns only what one call returns.
 */
import { capturePage } from "./page-capture";

import { fetchInPage, type FetchedFile } from "./fetch-in-page";
import { ElementIds, measurePage } from "./measure";
import { pageInfoOf } from "./names";
import { listenForPanel } from "../live/page";
import { pickOnPage } from "./picker";
import { covered, prepareTile, restoreTiles } from "./tiles";
import type { PageMeasure } from "./types";

export const CAPTURE_ID_ATTRIBUTE = "data-hl-capture-id";

type Host = {
  __hyperlocaliseCapture?: InjectedApi;
  __hyperlocaliseIds?: ElementIds;
  __hyperlocaliseListening?: boolean;
};

/** Kept between captures, so what someone hid stays hidden when they capture the tab again. */
const ids = ((globalThis as Host).__hyperlocaliseIds ??= new ElementIds());

const api = {
  info: () => pageInfoOf(document),
  measure: (): PageMeasure => measurePage(document, ids),
  pick: (kind: "area" | "element") => pickOnPage(kind),
  prepareTile,
  restoreTiles,
  covered,
  snapshot: (stylesheets: Record<string, string>) =>
    capturePage({
      stylesheets,
      onElement: (original: Element, clone: Element) =>
        clone.setAttribute(CAPTURE_ID_ATTRIBUTE, String(ids.idOf(original))),
    }),
  fetchFiles: (urls: string[]): Promise<FetchedFile[]> => fetchInPage(urls),
};

export type InjectedApi = typeof api;

(globalThis as Host).__hyperlocaliseCapture = api;

if (!(globalThis as Host).__hyperlocaliseListening) {
  (globalThis as Host).__hyperlocaliseListening = true;
  listenForPanel(ids);
}
