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

import { Language } from "@/components/ui/language";

import { UseWinner } from "./use-winner";
import { useWinningModelMessages as messages } from "./use-winning-model.messages";

/** What it takes to translate files with the model that won. */
export type WinningModel = {
  /**
   * `inUse` when files in this language are translated with it already, `needsKey` when that takes
   * the workspace's own key.
   */
  status: "ready" | "inUse" | "needsKey";
  /** The company whose key it needs. */
  company: string;
  /** Makes it the model of the language, and rejects when that wasn't saved. */
  onUse: () => Promise<void>;
  /** A link without content to the settings of the AI models. */
  settingsLink: ReactElement;
};

/** Under the result of an eval of models that the new one won: use it for files in this language. */
export function UseWinningModel({
  model,
  locale,
  emphasis,
  winner: { status, company, onUse, settingsLink },
}: {
  /** The name of the model. */
  model: string;
  locale: string;
  /** Whether this is the next thing to do. */
  emphasis: boolean;
  winner: WinningModel;
}) {
  const settings = (label: keyof Pick<typeof messages, "openSettings" | "addKey">) => ({
    label: <FormattedMessage {...messages[label]} />,
    link: settingsLink,
  });
  return (
    <UseWinner
      subject={<Language locale={locale} show="name" />}
      done={status === "inUse"}
      emphasis={emphasis}
      onUse={status === "ready" ? onUse : undefined}
      useLabel={<FormattedMessage {...messages.use} />}
      failedTitle={messages.failed}
      settings={
        status === "ready" ? undefined : settings(status === "inUse" ? "openSettings" : "addKey")
      }
    >
      <FormattedMessage {...messages[status]} values={{ model, company }} />
    </UseWinner>
  );
}
