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
import { List } from "@/components/ui/list";
import { BroadcastIcon, PlayIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { visualWorkflowEditorMessages as messages } from "./visual-workflow-editor.messages";

/** A step a test run is about to run for real, and the mocked steps whose test data it reads. */
export type RealTestStep = { nodeId: string; title: string; fedBy: string[] };

/** Asks before a test run in which some steps call out for real. */
export function VisualWorkflowRealTestDialog({
  steps,
  onOpenChange,
  onConfirm,
}: {
  /** The steps that run for real; the dialog is open while there are any. */
  steps: readonly RealTestStep[];
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const intl = useIntl();

  return (
    <AlertDialog open={steps.length > 0} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.confirmRealTestTitle} values={{ count: steps.length }} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage {...messages.confirmRealTestDescription} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <List size="small">
          {steps.map((step) => (
            <Row tagName="li" key={step.nodeId} spacing="1u" alignY="start" width="auto">
              <BroadcastIcon weight="bold" className="mt-0.5 size-3.5 shrink-0 text-warning" />
              <Box tagName="span" display="grid" spacing="0.25u">
                <Text tagName="span" size="inherit">
                  <Text tagName="span" weight="medium" size="inherit">
                    {step.title}
                  </Text>{" "}
                  <Text tagName="span" font="mono" size="xsmall" tone="subtle">
                    {step.nodeId}
                  </Text>
                </Text>
                {step.fedBy.length > 0 ? (
                  <Text tagName="span" tone="warn" size="inherit">
                    {intl.formatMessage(messages.confirmRealTestFedBy, {
                      steps: intl.formatList(step.fedBy, { type: "conjunction" }),
                    })}
                  </Text>
                ) : null}
              </Box>
            </Row>
          ))}
        </List>
        <AlertDialogFooter>
          <AlertDialogCancel>
            <FormattedMessage {...messages.confirmRealTestCancel} />
          </AlertDialogCancel>
          <Button onClick={onConfirm}>
            <PlayIcon data-icon="inline-start" />
            <FormattedMessage {...messages.confirmRealTestRun} />
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
