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
import { observer } from "mobx-react-lite";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/primitives/cn";

import {
  findSegmentBlocks,
  previewTextBlocks,
  type PreviewSegmentCandidate,
} from "../file-view/content-editor-preview-segment-link";
import { useContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync-context";
import { ContentEditorPresenceMarker } from "./content-editor-presence-marker";

/** Typing changes the document many times a second. The marks can wait for a pause. */
const FIND_DELAY_MS = 150;
/** Room between the coloured bar and the text beside it. */
const BLOCK_INSET = 8;

/** What the marks need to know about the open document. */
export type PresenceBlocksDocument = {
  fileId: string;
  targetLocale: string;
  /** The file's strings, with the texts they may be shown as. */
  segments: readonly PreviewSegmentCandidate[];
};

type BlocksProps = {
  document: PresenceBlocksDocument;
  /** The rendered document: an element, or the body of a frame. Null while there is none. */
  root: HTMLElement | null;
};

/**
 * Marks the paragraphs that other people are in, over a document edited as a whole. It is drawn on
 * top and never put in the document, whose markup is what gets saved. Put it in a positioned
 * element that holds the document.
 */
export const ContentEditorPresenceBlocks = observer(function ContentEditorPresenceBlocks({
  document,
  root,
}: BlocksProps) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const strings =
    useContentEditorLiveSync()?.presence.stringsWithPeople(
      document.fileId,
      document.targetLocale,
    ) ?? [];
  if (!root || strings.length === 0) return null;
  return <Blocks document={document} root={root} strings={strings} />;
});

type Mark = {
  segmentIds: string[];
  top: number;
  left: number;
  width: number;
  height: number;
};

function Blocks({
  document,
  root,
  strings,
}: {
  document: PresenceBlocksDocument;
  root: HTMLElement;
  strings: readonly string[];
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<readonly Mark[]>([]);
  const segmentsRef = useRef(document.segments);
  segmentsRef.current = document.segments;
  const stringKey = strings.join("\0");
  const textKey = document.segments
    .filter((segment) => strings.includes(segment.id))
    .flatMap((segment) => segment.texts)
    .join("\0");
  const frame = root.ownerDocument.defaultView?.frameElement;
  const isFramed = root.ownerDocument !== globalThis.document && Boolean(frame);

  useEffect(() => {
    let blocks = new Map<Element, string[]>();
    let findTimer: ReturnType<typeof setTimeout> | undefined;
    let placeFrame: number | undefined;

    const place = () => {
      placeFrame = undefined;
      const layer = layerRef.current?.getBoundingClientRect();
      if (!layer) return;
      const origin = isFramed && frame ? frameOrigin(frame) : { top: 0, left: 0 };
      const next = [...blocks].flatMap(([block, segmentIds]): Mark[] => {
        const box = block.getBoundingClientRect();
        // The rendered document is hidden while the person edits its code.
        if (box.width === 0 || box.height === 0) return [];
        return [
          {
            segmentIds,
            top: Math.round(box.top + origin.top - layer.top),
            left: Math.round(box.left + origin.left - layer.left) - BLOCK_INSET,
            width: Math.round(box.width) + BLOCK_INSET * 2,
            height: Math.round(box.height),
          },
        ];
      });
      setMarks((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    const schedulePlace = () => {
      placeFrame ??= requestAnimationFrame(place);
    };
    const find = () => {
      const elements = previewTextBlocks(root);
      const found = findSegmentBlocks(
        stringKey.split("\0"),
        segmentsRef.current,
        elements.map((element) => element.textContent ?? ""),
      );
      blocks = new Map();
      for (const [segmentId, index] of found) {
        const element = elements[index]!;
        blocks.set(element, [...(blocks.get(element) ?? []), segmentId]);
      }
      place();
    };

    find();
    const mutations = new MutationObserver(() => {
      clearTimeout(findTimer);
      findTimer = setTimeout(find, FIND_DELAY_MS);
      schedulePlace();
    });
    mutations.observe(root, { childList: true, characterData: true, subtree: true });
    const resizes = new ResizeObserver(schedulePlace);
    resizes.observe(root);
    if (layerRef.current) resizes.observe(layerRef.current);
    // A frame scrolls its own document under the marks. Elsewhere they scroll along with it.
    const view = isFramed ? root.ownerDocument.defaultView : null;
    view?.addEventListener("scroll", schedulePlace, { passive: true });
    return () => {
      clearTimeout(findTimer);
      if (placeFrame !== undefined) cancelAnimationFrame(placeFrame);
      mutations.disconnect();
      resizes.disconnect();
      view?.removeEventListener("scroll", schedulePlace);
    };
  }, [frame, isFramed, root, stringKey, textKey]);

  return (
    <div
      ref={layerRef}
      data-slot="presence-blocks"
      // Isolated, so that the marks stay under the toolbar above the document.
      className={cn("pointer-events-none absolute inset-0 isolate", isFramed && "overflow-hidden")}
    >
      {marks.map(({ segmentIds, ...box }) => (
        <div key={segmentIds.join("\0")} className="absolute" style={box}>
          <ContentEditorPresenceMarker
            segmentIds={segmentIds}
            targetLocale={document.targetLocale}
          />
        </div>
      ))}
    </div>
  );
}

/** Where a frame's own document starts on the page, inside its border. */
function frameOrigin(frame: Element) {
  const box = frame.getBoundingClientRect();
  return { top: box.top + frame.clientTop, left: box.left + frame.clientLeft };
}
