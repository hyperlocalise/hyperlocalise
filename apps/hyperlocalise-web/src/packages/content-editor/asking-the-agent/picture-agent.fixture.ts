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
import { useRef, useState } from "react";

import type { PictureAgent, PictureText } from "./word-changes";

type SampleAnswer = { answer?: string; problem?: string; words?: Record<number, string> };

/** An agent for stories: it answers every question with the next of these after a moment. */
export function useSampleAgent(answers: SampleAnswer[], delay = 600): PictureAgent {
  const texts = useRef<PictureText[]>([]);
  const asked = useRef(0);
  const [isWorking, setIsWorking] = useState(false);
  const [last, setLast] = useState<SampleAnswer | null>(null);
  const [suggestions, setSuggestions] = useState<PictureAgent["suggestions"]>([]);
  return {
    isWorking,
    answer: last?.answer ?? "",
    problem: last?.problem ?? null,
    suggestions,
    onTaken: (id) => setSuggestions((current) => current.filter((each) => each.id !== id)),
    onTextsChange: (current) => {
      texts.current = current;
    },
    onAsk: async () => {
      const before = texts.current;
      const next = answers[asked.current++ % answers.length]!;
      setIsWorking(true);
      setTimeout(() => {
        const words = before.flatMap(({ id, number, translation }) =>
          next.words?.[number] ? [{ id, before: translation, after: next.words[number] }] : [],
        );
        setLast(next);
        setIsWorking(false);
        if (words.length) setSuggestions([{ id: `answer-${asked.current}`, words }]);
      }, delay);
      return true;
    },
    onOpenChat: last ? () => undefined : undefined,
  };
}
