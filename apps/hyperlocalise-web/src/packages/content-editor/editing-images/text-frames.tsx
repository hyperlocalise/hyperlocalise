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
import { cn } from "@/lib/primitives/cn";
import type { ImageTextRegion } from "@/lib/projects/files/image-text-layers";
import { imageTextListMessages } from "./image-text-list.messages";
import type { ImageTextState } from "./image-text-state";
import { imageViewerMessages as messages } from "./image-viewer.messages";
import { TextNumber } from "./text-number";

/** One text on a picture. Its number is the one in the list beside the picture. */
export type TextFrame = {
  id: string;
  number: number;
  /** Its place, as parts of the width and height of the picture. */
  bounds: ImageTextRegion["bounds"];
  state: ImageTextState | null;
  /** Its translation is much longer than the original. */
  mayNotFit?: boolean;
};

/**
 * Two thin lines, light and dark, so that a frame is seen on any picture and colors none of it.
 * Only the picked text and what needs work have a color.
 */
function frameLines({ state, mayNotFit }: TextFrame, isPicked: boolean) {
  if (isPicked) return "border-2 border-primary-solid outline-background";
  if (state === "mismatch") return "border-2 border-destructive-solid outline-background";
  if (mayNotFit) return "border-2 border-warning-solid outline-background";
  return "border border-background outline-foreground/40";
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

/**
 * The frames around the texts of a picture, thin and without color so that people look at the
 * picture. Put them in a box of the size of the picture.
 */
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
    const { id, number, bounds, state, mayNotFit } = frame;
    const states = [
      state && imageTextListMessages[state],
      mayNotFit && imageTextListMessages.mayNotFit,
    ]
      .filter((message) => message !== null && message !== false && message !== undefined)
      .map((message) => intl.formatMessage(message));
    const isSelected = selectedId === id;
    const name = intl.formatMessage(messages.select, { index: number });
    return (
      <button
        key={id}
        id={frameIds && textFrameId(frameIds, id)}
        type="button"
        data-slot="media-mark"
        aria-label={
          states.length === 0
            ? name
            : intl.formatMessage(messages.selectWithState, {
                name,
                state: intl.formatList(states, { type: "unit" }),
              })
        }
        aria-pressed={isSelected}
        onClick={(event) => onSelect(id, event.detail > 0)}
        className={cn(
          "pointer-events-auto absolute rounded-xs outline-1 focus-visible:outline-2 focus-visible:outline-ring",
          frameLines(frame, isSelected),
        )}
        style={{
          left: `${bounds.x * 100}%`,
          top: `${bounds.y * 100}%`,
          width: `${bounds.width * 100}%`,
          height: `${bounds.height * 100}%`,
          zIndex: stackingOf(frame, frames),
        }}
      >
        <span className="absolute bottom-full left-0 mb-0.5">
          <TextNumber state={state} mayNotFit={mayNotFit} isPicked={isSelected} onPicture>
            {intl.formatNumber(number)}
          </TextNumber>
        </span>
      </button>
    );
  });
}
