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
import type { Person } from "@/components/ui/person-avatar";
import type { MqmDimension, MqmSeverity, MqmSubcategory } from "@/packages/qa/setting-checks/mqm";

/** An error the reviewer marked in one string. */
export type SampleError = {
  id: string;
  dimension: MqmDimension;
  subcategory: MqmSubcategory | null;
  severity: MqmSeverity;
  /** UTF-16 offsets in the translation; null for an error in the whole string. */
  spanStart: number | null;
  spanEnd: number | null;
  comment: string;
};

/** Random strings give the score. Risky ones, chosen for their low AI estimate, never do. */
export type SamplePart = "random" | "risky";

export type SampleString = {
  id: string;
  part: SamplePart;
  source: string;
  /** The translation as it was when the sample was made. */
  target: string;
  words: number;
  /** The AI estimate, 0 to 100. Only strings of a scan that made estimates have one. */
  estimate: number | null;
  checked: boolean;
  errors: readonly SampleError[];
};

/** What an error costs, from the project's QA settings when the sample was made. */
export type SampleRules = {
  passMark: number;
  severityPoints?: Partial<Record<MqmSeverity, number>>;
  dimensionWeights?: Partial<Record<MqmDimension, number>>;
};

export type SeverityCounts = Partial<Record<MqmSeverity, number>>;

/** What the manager did about a finished sample. */
export type SampleOutcome = "sent_back" | "rest";

/** A sample as the finished task's page shows it. */
export type Sample = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  /** Null when they left the workspace. */
  reviewer: Person | null;
  /** The person who translated. Null when AI did, or several people. */
  translator: Person | null;
  status: "to_do" | "checking" | "done";
  /** How much of the task the random part is, in percent. */
  percent: number;
  randomStrings: number;
  riskyStrings: number;
  checkedStrings: number;
  /** Words of the random part, which the score divides by. */
  words: number;
  passMark: number;
  score: number;
  passed: boolean;
  /** Errors in the random part. */
  errors: SeverityCounts;
  /** Errors in the risky part, and how many of its strings were looked at. */
  riskyErrors: SeverityCounts;
  riskyChecked: number;
  /** The reviewer stopped because it couldn't pass any more. */
  stoppedEarly: boolean;
  outcome: SampleOutcome | null;
  /** Strings of the task that nobody checked. */
  stringsLeft: number;
  /** Whether the task is a person's and still done. AI work has nobody to go back to. */
  canSendBack: boolean;
  /** What Check more adds, or null when there are no more strings to add. */
  more: { strings: number; words: number } | null;
};

/** How many strings and words each size takes. */
export type SampleSize = { percent: number; strings: number; words: number };

/** Below this many words, one error moves the score a lot. */
export const RELIABLE_SAMPLE_WORDS = 1000;

export type StartSampleValues = {
  targetLocale: string;
  percent: number;
  risky: boolean;
  reviewerUserId: string;
};
