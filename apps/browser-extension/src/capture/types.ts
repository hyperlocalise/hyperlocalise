/** What a capture holds before the person reviews it. It stays in memory, never on disk. */

/** A rectangle in CSS pixels, measured from the top left of the page (not the window). */
export type Box = { x: number; y: number; width: number; height: number };

export type CaptureMode = "preview" | "visible" | "whole-page" | "area" | "element";

/** An element that shows text of its own. */
export type MeasuredText = {
  /** The element's ID in the snapshot (`data-hl-capture-id`). */
  id: number;
  /** The element's text when it is one run of text, which is what a string can replace. */
  text: string | null;
  boxes: Box[];
};

export type MeasuredPicture = { id: number; box: Box };

/** Where things sit on the live page, so the same things can be covered in the screenshot. */
export type PageMeasure = {
  texts: MeasuredText[];
  /** Form fields that hold something. Always covered. */
  values: Box[];
  pictures: MeasuredPicture[];
  /** Frames, canvases and players: their pixels can hold text nobody can read from here. */
  opaque: Box[];
  scroll: { x: number; y: number };
  viewport: { width: number; height: number };
  pageSize: { width: number; height: number };
};

export type PageInfo = {
  title: string;
  /** Language of the page, from `<html lang>`. Empty when the page does not say. */
  locale: string;
  direction: "ltr" | "rtl";
};

/** A name taken from the page, as people would call the captured part. */
export type NameHints = { testId: string; id: string; label: string; heading: string };

export type CaptureProblem = { code: string; message: string };

/** An image or font the page uses. `base64` is null when it could not be read. */
export type SnapshotResource = { token: string; kind: "image" | "font"; base64: string | null };

export type PageSnapshot = {
  /** `index.html` and its stylesheets. They name resources by token until the bundle is written. */
  files: Record<string, string>;
  resources: SnapshotResource[];
  /** Strings the page names itself, by the `data-hl-node` of their element. */
  nodes: { id: string; key: string; sourcePath?: string }[];
  problems: CaptureProblem[];
  /** Origins whose files can only be read once the person allows it. */
  blockedOrigins: string[];
};

export type Screenshot = {
  dataUrl: string;
  /** The part of the page the image shows. */
  area: Box;
};

export type Capture = {
  id: string;
  mode: CaptureMode;
  tabId: number;
  capturedAt: string;
  info: PageInfo;
  nameHints: NameHints | null;
  measure: PageMeasure;
  screenshot: Screenshot | null;
  snapshot: PageSnapshot | null;
};
