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
import { CheckCircleIcon } from "@phosphor-icons/react";
import { useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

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
  const intl = useIntl();
  const failure = useFailureNotice();
  const [saving, setSaving] = useState(false);

  async function use() {
    failure.clear();
    setSaving(true);
    try {
      await onUse();
    } catch (error) {
      failure.show(intl.formatMessage(messages.failed), error);
    } finally {
      setSaving(false);
    }
  }

  const settings = (label: keyof Pick<typeof messages, "openSettings" | "addKey">) => (
    <Button variant="outline" render={settingsLink}>
      <FormattedMessage {...messages[label]} />
    </Button>
  );
  return (
    <Rows spacing="1u">
      <Row spacing="1.5u" alignY="center" wrap="wrap">
        <Text tagName="span" size="small">
          <Language locale={locale} show="name" />
        </Text>
        {status === "inUse" ? (
          <>
            <Row spacing="0.5u" alignY="center" role="status">
              <CheckCircleIcon weight="fill" />
              <Text size="small">
                <FormattedMessage {...messages.inUse} values={{ model }} />
              </Text>
            </Row>
            {settings("openSettings")}
          </>
        ) : status === "needsKey" ? (
          <>
            <Text size="small">
              <FormattedMessage {...messages.needsKey} values={{ model, company }} />
            </Text>
            {settings("addKey")}
          </>
        ) : (
          <>
            <Text size="small">
              <FormattedMessage {...messages.ready} values={{ model }} />
            </Text>
            <Button
              type="button"
              variant={emphasis ? "default" : "outline"}
              pending={saving}
              onClick={() => void use()}
            >
              <FormattedMessage {...messages.use} />
            </Button>
          </>
        )}
      </Row>
      {failure.notice}
    </Rows>
  );
}
