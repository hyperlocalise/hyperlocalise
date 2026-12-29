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
import { useState, type ReactElement, type ReactNode } from "react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

/** Under a result: what using the winner does, and the button for it. */
export function UseWinner({
  subject,
  children,
  done,
  emphasis,
  onUse,
  useLabel,
  failedTitle,
  settings,
}: {
  /** What it is used for, such as a language, unless the text says it. */
  subject?: ReactNode;
  /** What happens, what is the case already, or why it isn't possible. */
  children: ReactNode;
  /** It is in use already. */
  done: boolean;
  /** Whether this is the next thing to do. */
  emphasis: boolean;
  /** Rejects when it wasn't saved. Left out when there is nothing to do here. */
  onUse?: () => Promise<void>;
  useLabel: ReactNode;
  failedTitle: MessageDescriptor;
  /** Where people change it by hand. The link has no content. */
  settings?: { label: ReactNode; link: ReactElement };
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [saving, setSaving] = useState(false);

  async function use(save: () => Promise<void>) {
    failure.clear();
    setSaving(true);
    try {
      await save();
    } catch (error) {
      failure.show(intl.formatMessage(failedTitle), error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Rows spacing="1u">
      <Row spacing="1.5u" alignY="center" wrap="wrap">
        {subject ? (
          <Text tagName="span" size="small">
            {subject}
          </Text>
        ) : null}
        {done ? (
          <Row width="content" spacing="0.5u" alignY="center" role="status">
            <CheckCircleIcon weight="fill" />
            <Text size="small">{children}</Text>
          </Row>
        ) : (
          <Text size="small">{children}</Text>
        )}
        {onUse ? (
          <Button
            type="button"
            variant={emphasis ? "default" : "outline"}
            pending={saving}
            onClick={() => void use(onUse)}
          >
            {useLabel}
          </Button>
        ) : null}
        {settings ? (
          <Button variant="outline" render={settings.link}>
            {settings.label}
          </Button>
        ) : null}
      </Row>
      {failure.notice}
    </Rows>
  );
}
