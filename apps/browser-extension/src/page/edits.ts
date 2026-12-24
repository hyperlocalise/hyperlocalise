import type { Box } from "../capture/types";

import type { BindingChoices } from "./match-strings";

/** What the person changed in the review. Applied to a copy; the capture itself stays as it was. */
export type Edits = {
  /** Hide every text that is not a string of the project, such as names, amounts and emails. */
  hideOtherText: boolean;
  hidePictures: boolean;
  /** Cover frames, canvases and videos in the screenshot. */
  coverEmbeds: boolean;
  /** Elements whose text and pictures are hidden. */
  hidden: readonly number[];
  /** Elements left out of the page. */
  removed: readonly number[];
  /** Pictures of hidden elements. They are left out of the bundle, wherever else they are used. */
  hiddenTokens: readonly string[];
  /** Parts of the screenshot the person covered by hand. */
  covers: readonly Box[];
  choices: BindingChoices;
};

export const INITIAL_EDITS: Edits = {
  hideOtherText: true,
  hidePictures: false,
  coverEmbeds: true,
  hidden: [],
  removed: [],
  hiddenTokens: [],
  covers: [],
  choices: {},
};
