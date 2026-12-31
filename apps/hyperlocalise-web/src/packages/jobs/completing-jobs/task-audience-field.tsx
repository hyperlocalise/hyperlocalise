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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { taskAudienceFieldMessages as messages } from "./task-audience-field.messages";

/** Who a task is for, on its page. With `onChange`, there is a button to change it. */
export function TaskAudienceField({
  audience,
  disabled = false,
  done,
  onChange,
}: {
  /** The people and teams that can take the task, or null when it goes to one person. */
  audience: { name: string; roles?: string[] | null }[] | null;
  disabled?: boolean;
  /** Shown after it, once a change is saved. */
  done?: ReactNode;
  onChange?: () => void;
}) {
  const intl = useIntl();
  const names = audience?.map(({ name, roles }) =>
    roles && roles.length > 0
      ? intl.formatMessage(messages.taskAudienceEntryWithRoles, {
          name,
          roles: roles.map((role) => role.replaceAll("_", " ")).join(", "),
        })
      : name,
  );

  return (
    <Row
      tagName="span"
      spacing="1u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      <Text tagName="span" size="inherit">
        {names
          ? intl.formatList(names, { type: "unit" })
          : intl.formatMessage(messages.taskAudienceOnePerson)}
      </Text>
      {onChange ? (
        <Button size="xs" variant="ghost" disabled={disabled} onClick={onChange}>
          <FormattedMessage {...messages.editTaskAudience} />
        </Button>
      ) : null}
      {done}
    </Row>
  );
}
