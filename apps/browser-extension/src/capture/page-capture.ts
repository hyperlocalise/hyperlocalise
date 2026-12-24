/**
 * The page serializer the CLI's Storybook capture uses too, so an extension bundle and a CI
 * bundle are the same thing. It is plain JavaScript because Playwright injects it as it is.
 */
import * as shared from "../../../../internal/previewcapture/page-capture.mjs";

import type { CaptureProblem } from "./types";

export type CapturedPage = {
  /** `index.html` and its stylesheets, naming resources by token. */
  files: Record<string, string>;
  resources: { url: string; token: string; kind: "image" | "font" }[];
  /** Stylesheets of other origins, which only a second call with their text can include. */
  wantedStylesheets: string[];
  nodes: { id: string; key: string; sourcePath?: string }[];
  problems: CaptureProblem[];
};

type CaptureOptions = {
  stylesheets?: Record<string, string>;
  onElement?: (original: Element, clone: Element) => void;
};

export const capturePage = shared.capturePage as unknown as (
  options: CaptureOptions,
) => CapturedPage;

/** Gives resources their final names. A null place removes every use of that resource. */
export const placeResources = shared.placeResources as unknown as (
  files: Record<string, string>,
  places: Record<string, { path: string; density?: number } | null>,
) => Record<string, string>;
