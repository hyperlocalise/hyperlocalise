"use client";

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
/* oxlint-disable hyperlocalise/start-end-classes -- The marks sit at places on the picture. */
import { useIntl } from "react-intl";
import { STATUS_STYLES } from "@/components/ui/status-badge";
import { cn } from "@/lib/primitives/cn";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import { IMAGE_TEXT_STATUS } from "./image-text-list";
import { imageTextListMessages } from "./image-text-list.messages";
import type { ImageTextState } from "./image-text-state";
import { imageViewerMessages as messages } from "./image-viewer.messages";

/** One text on a picture. Its number is the one in the list beside the picture. */
export type TextFrame = {
  id: string;
  number: number;
  /** Its place, as parts of the width and height of the picture. */
  bounds: ImageTextRegion["bounds"];
  state: ImageTextState | null;
};

/** The color of a frame and its number. Only what needs a person stands out from the others. */
const FRAME_CLASS_NAMES = {
  plain: { frame: "border-primary/60", number: "bg-primary-solid text-primary-foreground" },
  outdated: { frame: "border-warning-solid", number: "bg-warning-solid text-warning-foreground" },
  mismatch: {
    frame: "border-destructive-solid",
    number: "bg-destructive-solid text-destructive-foreground",
  },
  matches: { frame: "border-success-solid", number: "bg-success-solid text-success-foreground" },
} as const;

function frameLook(state: ImageTextState | null) {
  return state === null || state === "unchecked" || state === "adapted" ? "plain" : state;
}

/** Smaller frames go on top, or a card's own frame would keep people from the texts on it. */
function stackingOf(frame: TextFrame, frames: TextFrame[]) {
  const area = ({ bounds }: TextFrame) => bounds.width * bounds.height;
  return frames.filter((other) => area(other) > area(frame)).length;
}

/** The id of the frame of one text, to come back to it from the list. */
export function textFrameId(listId: string, textId: string) {
  return `${listId}-frame-${textId}`;
}

/** The frames around the texts of a picture. Put them in a box of the size of the picture. */
export function TextFrames({
  frames,
  selectedId,
  frameIds,
  onSelect,
}: {
  frames: TextFrame[];
  selectedId: string | null;
  /** Gives the frames ids, for the one picture people come back to from the list. */
  frameIds?: string;
  /** `byPointer` is false for a frame opened with the keyboard. */
  onSelect: (id: string, byPointer: boolean) => void;
}) {
  const intl = useIntl();
  return frames.map((frame) => {
    const { id, number, bounds, state } = frame;
    const look = frameLook(state);
    const status = look === "plain" ? null : IMAGE_TEXT_STATUS[look];
    const StateIcon = status && STATUS_STYLES[status].icon;
    const isSelected = selectedId === id;
    const name = intl.formatMessage(messages.select, { index: number });
    return (
      <button
        key={id}
        id={frameIds && textFrameId(frameIds, id)}
        type="button"
        data-slot="media-mark"
        aria-label={
          state === null
            ? name
            : intl.formatMessage(messages.selectWithState, {
                name,
                state: intl.formatMessage(imageTextListMessages[state]),
              })
        }
        aria-pressed={isSelected}
        onClick={(event) => onSelect(id, event.detail > 0)}
        className={cn(
          // Faint, and only where it helps: the text under a frame has to stay readable.
          // oxlint-disable-next-line hyperlocalise/semantic-colors -- The picture shows through.
          "pointer-events-auto absolute border duration-feedback hover:bg-primary-solid/10 hover:transition-[background-color] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          FRAME_CLASS_NAMES[look].frame,
          // oxlint-disable-next-line hyperlocalise/semantic-colors -- The picture shows through.
          isSelected && "bg-primary-solid/10 ring-2 ring-primary-solid",
        )}
        style={{
          left: `${bounds.x * 100}%`,
          top: `${bounds.y * 100}%`,
          width: `${bounds.width * 100}%`,
          height: `${bounds.height * 100}%`,
          zIndex: stackingOf(frame, frames),
        }}
      >
        <span
          className={cn(
            "absolute -top-4 left-0 flex items-center gap-0.5 rounded-sm px-1 text-2xs tabular-nums sm:-top-5 sm:text-xs",
            FRAME_CLASS_NAMES[look].number,
          )}
        >
          {number}
          {StateIcon ? <StateIcon aria-hidden className="size-3" /> : null}
        </span>
      </button>
    );
  });
}
