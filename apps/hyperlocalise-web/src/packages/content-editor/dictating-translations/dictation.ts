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
import { createContext, use } from "react";

export type DictationRequest = {
  /** The file and language of the translation. */
  sourcePath?: string;
  targetLocale: string;
  /** The recording from `recordSpeech`. */
  audio: Blob;
  /** Words to expect, such as the string's glossary terms. */
  phrases: string[];
  signal: AbortSignal;
};

/** Turns a recording into text, which is empty when nobody spoke. */
export type Transcribe = (request: DictationRequest) => Promise<string>;

/**
 * Puts what was heard into the translation field, and the cursor after it when `focus` is set.
 * Null while there is no field to write in.
 */
export type InsertSpokenText = (spoken: string, options: { focus: boolean }) => void;

/** Null where people can't dictate, so no button shows. The app fills it in around the editor. */
export const DictationContext = createContext<Transcribe | null>(null);

export const useDictation = () => use(DictationContext);
