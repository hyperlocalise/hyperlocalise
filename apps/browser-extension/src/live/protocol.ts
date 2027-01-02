/** What the side panel and the page say to each other. The page's scripts cannot listen in. */

export const PANEL_PORT = "hyperlocalise-live";

export type LiveText = {
  id: number;
  /** What the page itself shows here, also while a translation is in its place. */
  text: string;
  /** The key the page names, if it does. */
  key: string | null;
  sourcePath: string | null;
};

export type ToPage =
  /** The elements that show a string, with the text to put there or null for the page's own. */
  | { type: "show"; entries: { id: number; text: string | null }[] }
  | { type: "select"; ids: number[]; scroll: boolean }
  /** Whether a click on a string chooses it, or does what the page wants. */
  | { type: "picking"; on: boolean };

export type FromPage = { type: "texts"; texts: LiveText[] } | { type: "picked"; id: number };
