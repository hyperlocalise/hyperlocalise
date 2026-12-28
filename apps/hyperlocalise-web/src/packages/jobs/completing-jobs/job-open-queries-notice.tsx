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

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { QueriesIcon } from "@/components/ui/app-icons";
import { Text } from "@/components/ui/typography";

import { jobOpenQueriesNoticeMessages as messages } from "./job-open-queries-notice.messages";

/** Open queries on a task's languages, so the person finishing it sees them first. */
export function JobOpenQueriesNotice({
  count,
  targetLocales,
  renderQueriesLink,
}: {
  count: number;
  targetLocales: readonly string[];
  renderQueriesLink: (props: { className: string; children: ReactNode }) => ReactNode;
}) {
  const intl = useIntl();

  return (
    <Alert announce="static">
      <QueriesIcon />
      <AlertTitle>
        <FormattedMessage {...messages.title} values={{ count }} />
      </AlertTitle>
      <AlertDescription spacing="1u">
        <Text size="inherit">
          <FormattedMessage
            {...messages.description}
            values={{ locales: intl.formatList([...targetLocales]) }}
          />
        </Text>
        {renderQueriesLink({
          className: "w-fit font-medium text-foreground underline underline-offset-4",
          children: <FormattedMessage {...messages.viewQueries} />,
        })}
      </AlertDescription>
    </Alert>
  );
}
