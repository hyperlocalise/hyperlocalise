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
import type { EmailType } from "./email-names";

/** Written as `{{due}}` in a text, and filled in for each email. */
export type EmailVariable =
  | "recipient"
  | "title"
  | "actor"
  | "project"
  | "words"
  | "due"
  | "workspace";

/** For readers whose language has no words of its own. */
export const EVERY_LANGUAGE = "all";

/** A blank text is ours. */
export type EmailText = { subject: string; message: string };

/** The words of one email in one language. It stays, blank, after people go back to ours. */
export type SavedEmail = EmailText & { type: string; locale: string; revision: number };

/** An email as it is being written. */
export type EmailDraft = EmailText & { type: EmailType; locale: string };

export type EmailTextProblem =
  | { kind: "too_long"; limit: number }
  | { kind: "web_address"; found: string }
  | { kind: "unknown_variable"; found: string };

/** On its own, or with other updates in one email. */
export type EmailLayout = "single" | "grouped";

export type EmailPreview = {
  subject: string;
  /** Our subject, for a field that is left blank. */
  standardSubject: string;
  html: string;
};

export type SaveEmailResult =
  | { status: "saved"; saved: SavedEmail }
  /** Someone else saved the email after it was opened. */
  | { status: "changed"; latest: SavedEmail | null };

/** The rules of an email, which the server checks too. */
export type EmailRules = {
  /** The languages that can have words of their own, besides `EVERY_LANGUAGE`. */
  locales: readonly string[];
  variables: (type: EmailType) => readonly EmailVariable[];
  problem: (field: keyof EmailText, text: string, type: EmailType) => EmailTextProblem | null;
};

export const hasOwnWords = ({ subject, message }: EmailText) =>
  subject.trim() !== "" || message.trim() !== "";
