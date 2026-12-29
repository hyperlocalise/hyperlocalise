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
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import type {
  ProjectCapture,
  ProjectCaptureProblem,
} from "@/packages/screenshots/describing-screenshots/capture";

import { capturesMessages as messages } from "./captures.messages";

const VISIBLE_PROBLEMS = 3;

/** Why the last upload of a capture was refused, and what shows instead. */
export function CaptureFailureNotice({
  capture,
  problems,
}: {
  capture: ProjectCapture;
  problems: ProjectCaptureProblem[];
}) {
  return (
    <Box
      borderRadius="medium"
      background="critical"
      paddingX="1.5u"
      paddingY="1u"
      textSize="xsmall"
      textTone="critical"
    >
      <Row tagName="p" spacing="1u" alignY="center" textWeight="medium">
        <WarningCircleIcon className="size-3.5 shrink-0" />
        <FormattedMessage {...messages.failureTitle} />
      </Row>
      {capture.latest ? (
        <Box tagName="p" paddingTop="0.25u">
          <FormattedMessage
            {...messages.failureKeepsPrevious}
            values={{ revision: capture.latest.revision }}
          />
        </Box>
      ) : null}
      <CaptureProblems problems={problems} />
    </Box>
  );
}

/** What is wrong inside an HTML preview, the first few problems. */
export function CaptureProblems({ problems }: { problems: ProjectCaptureProblem[] }) {
  if (problems.length === 0) return null;
  const hidden = problems.length - VISIBLE_PROBLEMS;
  return (
    <Box paddingTop="0.5u">
      <List spacing="0.5u">
        {problems.slice(0, VISIBLE_PROBLEMS).map((problem, index) => (
          <ListItem key={index}>
            <Text tagName="div" breakBehavior="word" size="inherit">
              {problem.path ? (
                <Text tagName="span" font="mono" size="inherit">
                  {problem.path}:{" "}
                </Text>
              ) : null}
              {problem.message}
            </Text>
          </ListItem>
        ))}
        {hidden > 0 ? (
          <ListItem>
            <FormattedMessage {...messages.moreProblems} values={{ count: hidden }} />
          </ListItem>
        ) : null}
      </List>
    </Box>
  );
}
