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
import { useEffect, useRef, useState } from "react";

import {
  EMPTY_VIDEO_REFINEMENTS,
  videoRefinementInstructions,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
import {
  VideoRefinementsConflictError,
  type VideoRefinementRequests,
} from "./video-refinement-requests";
import { inTimeOrder, videoTextState } from "./video-text-state";

/**
 * What someone asked for, to compare with what the translated video was made with. A text without
 * its own wording asks for nothing, so finding text alone doesn't call for a new version.
 */
function wishesOf(refinements: VideoRefinements) {
  return videoRefinementInstructions({
    ...refinements,
    elements: refinements.elements.filter((element) => videoTextState(element) !== "adapted"),
  });
}

/**
 * What people want from the translation of a video: loads it, saves it, and knows whether the
 * translated video was made with it. `requestsFor` gives null for a video the app does not keep.
 */
export function useVideoRefinements(requestsFor: () => VideoRefinementRequests | null) {
  const [draft, setDraft] = useState<VideoRefinements>(EMPTY_VIDEO_REFINEMENTS);
  // Set in an effect: which videos the app keeps depends on the address of the page.
  const [requests, setRequests] = useState<VideoRefinementRequests | null>(null);
  const [status, setStatus] = useState<"loading" | "idle" | "saving">("loading");
  const [failure, setFailure] = useState<"load" | "save" | "conflict" | null>(null);
  const [savedText, setSavedText] = useState(() => JSON.stringify(EMPTY_VIDEO_REFINEMENTS));
  const [applied, setApplied] = useState(() => wishesOf(EMPTY_VIDEO_REFINEMENTS));
  const [attempt, setAttempt] = useState(0);
  const revisionRef = useRef<string | null>(null);
  const requestsForRef = useRef(requestsFor);

  useEffect(() => {
    const controller = new AbortController();
    const found = requestsForRef.current();
    setRequests(found);
    if (!found) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    setFailure(null);
    found.load(controller.signal).then(
      ({ revision, refinements }) => {
        if (controller.signal.aborted) return;
        const loaded = { ...refinements, elements: inTimeOrder(refinements.elements) };
        revisionRef.current = revision;
        setDraft(loaded);
        setSavedText(JSON.stringify(loaded));
        setApplied(wishesOf(loaded));
        setStatus("idle");
      },
      () => {
        if (controller.signal.aborted) return;
        setFailure("load");
        setStatus("idle");
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function save(next: VideoRefinements = draft) {
    if (!requests) return true;
    setStatus("saving");
    setFailure(null);
    try {
      const saved = await requests.save({ revision: revisionRef.current, refinements: next });
      revisionRef.current = saved.revision;
      setSavedText(JSON.stringify(next));
      return true;
    } catch (cause) {
      setFailure(cause instanceof VideoRefinementsConflictError ? "conflict" : "save");
      return false;
    } finally {
      setStatus("idle");
    }
  }

  return {
    draft,
    setDraft,
    status,
    failure,
    canSave: requests !== null,
    isUnsaved: requests !== null && JSON.stringify(draft) !== savedText,
    /** False once people changed something that the translated video was not made with. */
    isApplied: wishesOf(draft) === applied,
    save,
    /** Loads what is saved again, in place of the changes here. */
    reload: () => setAttempt((current) => current + 1),
    /** Remembers that the translated video was made with this. Saves even after people have left. */
    async markMade(made: VideoRefinements) {
      const next: VideoRefinements = {
        ...made,
        elements: made.elements.map((element) => ({
          ...element,
          madeWith: {
            text: element.text,
            replacement: element.replacement,
            keepOriginal: element.keepOriginal,
          },
        })),
      };
      setDraft(next);
      setApplied(wishesOf(next));
      await save(next);
    },
  };
}
