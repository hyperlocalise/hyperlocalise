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
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { FieldError } from "@/components/ui/field";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { CreateExperimentProblem } from "../create-experiment-store";
import { flagDraftRowMessages } from "../choosing-content/flag-draft-row.messages";
import { draftProblemMessages as messages } from "./draft-problem.messages";

const PROBLEM_MESSAGES: Record<CreateExperimentProblem, MessageDescriptor> = {
  name_required: messages.problemName,
  key_invalid: messages.problemKey,
  key_taken: messages.problemKeyTaken,
  flag_required: flagDraftRowMessages.problemFlag,
  flag_key_invalid: messages.problemFlagKey,
  flag_repeated: messages.problemFlagRepeated,
  value_invalid: experimentWordsMessages.problemValue,
  split_total: messages.problemSplit,
  schedule_invalid: messages.problemSchedule,
  schedule_order: messages.problemScheduleOrder,
};

/** What is wrong with a field, for the `error` of an `OptionRow`. */
export function draftProblemText(code: CreateExperimentProblem | null) {
  return code ? <FormattedMessage {...PROBLEM_MESSAGES[code]} /> : null;
}

/** What is wrong with a field, under it. */
export function DraftProblem({ code }: { code: CreateExperimentProblem | null }) {
  return code ? <FieldError>{draftProblemText(code)}</FieldError> : null;
}
