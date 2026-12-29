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
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { UseWinner } from "./use-winner";
import { JOB_EXAMPLES, type PromptChanges } from "./winning-prompt";
import { useWinningPromptMessages as messages } from "./use-winning-prompt.messages";

/** What it takes to translate the project's files with the prompt that won. */
export type WinningPrompt = {
  /**
   * What using it changes in the project: nothing when files are translated with it already. Null
   * when file translation can't use it.
   */
  changes: PromptChanges | null;
  /** The name of the language that was compared. */
  language: string;
  /** Changes the project, and rejects when that wasn't saved. */
  onUse: () => Promise<void>;
  /** A link without content to the settings of the project. */
  settingsLink: ReactElement;
};

/** Under the result of an eval of prompts that the new one won: use it for the project's files. */
export function UseWinningPrompt({
  emphasis,
  winner: { changes, language, onUse, settingsLink },
}: {
  /** Whether this is the next thing to do. */
  emphasis: boolean;
  winner: WinningPrompt;
}) {
  const inUse = changes !== null && !changes.styleGuide && changes.examples === undefined;
  const canUse = changes !== null && !inUse;
  return (
    <UseWinner
      done={inUse}
      emphasis={emphasis}
      onUse={canUse ? onUse : undefined}
      useLabel={<FormattedMessage {...messages.use} />}
      failedTitle={messages.failed}
      settings={
        inUse
          ? { label: <FormattedMessage {...messages.openSettings} />, link: settingsLink }
          : undefined
      }
    >
      {changes === null ? <FormattedMessage {...messages.ownPrompt} /> : null}
      {inUse ? <FormattedMessage {...messages.inUse} /> : null}
      {changes?.styleGuide ? (
        <>
          <FormattedMessage {...messages.addsInstructions} values={{ language }} />{" "}
        </>
      ) : null}
      {changes?.examples === undefined ? null : (
        <FormattedMessage
          {...(changes.examples ? messages.turnsExamplesOn : messages.turnsExamplesOff)}
          values={{ count: JOB_EXAMPLES }}
        />
      )}
    </UseWinner>
  );
}
