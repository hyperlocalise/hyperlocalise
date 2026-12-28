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
import { z } from "zod";

/** The tool the agent offers new words for a picture with. The editor reads them from the reply. */
export const SUGGEST_PICTURE_WORDS_TOOL_NAME = "suggest_picture_words";

/** As many texts as the editor keeps for one image or video. */
const MAX_TEXTS = 100;
const MAX_TEXT_LENGTH = 4_000;
/** Enough of a text to know it by. A longer one is cut so that it can't crowd out the others. */
const MAX_CONTEXT_TEXT_LENGTH = 600;

const contextText = z.string().transform((value) => value.slice(0, MAX_CONTEXT_TEXT_LENGTH));

/** The numbered texts of the image or video that is open in the content editor. */
export const pictureContextSchema = z.object({
  kind: z.enum(["image", "video"]),
  words: z
    .array(
      z.object({
        number: z.number().int().positive(),
        source: contextText,
        translation: contextText,
        isPicked: z.boolean().optional(),
      }),
    )
    .transform((words) => words.slice(0, MAX_TEXTS)),
});

export type PictureContext = z.output<typeof pictureContextSchema>;

export const suggestPictureWordsSchema = z.object({
  words: z
    .array(
      z.object({
        number: z.number().int().positive().describe("The number of the text in the picture."),
        text: z.string().trim().min(1).max(MAX_TEXT_LENGTH).describe("The whole new translation."),
      }),
    )
    .min(1)
    .max(MAX_TEXTS),
});

export type SuggestedPictureWords = z.output<typeof suggestPictureWordsSchema>["words"];

/** The words in the input of a `suggest_picture_words` call, or none for anything else. */
export function suggestedPictureWords(input: unknown): SuggestedPictureWords {
  const parsed = suggestPictureWordsSchema.safeParse(input);
  return parsed.success ? parsed.data.words : [];
}

/** Lines for the person's message. The texts are customer content, so they are quoted. */
export function pictureContextLines(picture: PictureContext): string[] {
  if (picture.words.length === 0) return [];
  return [
    `- It is ${picture.kind === "image" ? "an image" : "a video"} with these numbered texts:`,
    ...picture.words.map(
      ({ number, source, translation, isPicked }) =>
        `  - Text ${number}${isPicked ? " (picked)" : ""}: ${JSON.stringify(source)}, translated as ${
          translation ? JSON.stringify(translation) : "nothing yet"
        }`,
    ),
  ];
}
