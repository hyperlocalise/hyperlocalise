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
import { UserCircleIcon, UsersIcon, WarningIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ChangedText } from "@/components/ui/changed-text";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Columns } from "@/components/ui/layout/columns";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text } from "@/components/ui/typography";

import type { IssueDetailIssue } from "./issue-detail";
import type {
  IssueDetailDraftStore,
  IssueTextChange,
  IssueTextField,
} from "./issue-detail-draft-store";
import { issueTextConflictMessages as messages } from "./issue-text-conflict.messages";

/**
 * Under the title or the description of a query when someone else saved another text while this
 * person was writing: both texts, and which one stays. Their own stays in the field until they choose.
 */
export const IssueTextConflict = observer(function IssueTextConflict({
  issue,
  draftStore,
  field,
  disabled,
  onSave,
}: {
  issue: IssueDetailIssue;
  draftStore: IssueDetailDraftStore;
  field: IssueTextField;
  /** While a change is being saved. */
  disabled: boolean;
  onSave: (change: IssueTextChange) => void;
}) {
  // Reads the store through a method: the React Compiler would cache its answer.
  "use no memo";
  const intl = useIntl();
  const isOpen = draftStore.isChangedMeanwhile(issue, field);
  const isTaken = draftStore.replacedDraft?.field === field;
  const mine = field === "title" ? draftStore.titleDraft : draftStore.descriptionDraft;
  const theirs = issue[field];
  const canKeepMine = field === "description" || mine.trim() !== "";

  return (
    // Mounted before it has anything to say, so that it is read out.
    <Box role="status" display={isOpen || isTaken ? "block" : "none"}>
      {isOpen ? (
        <Box border="standard" borderRadius="large" background="canvas" overflow="hidden">
          <Box paddingX="1.5u" paddingY="1u">
            <Row spacing="1u" alignY="start">
              <WarningIcon
                weight="fill"
                className="mt-0.5 size-4 shrink-0 text-warning-solid"
                aria-hidden
              />
              <Rows spacing="0">
                <Text size="small" weight="medium">
                  <FormattedMessage
                    {...(field === "title" ? messages.titleChanged : messages.descriptionChanged)}
                  />
                </Text>
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.detail} />
                </Text>
              </Rows>
            </Row>
          </Box>
          <TextLine
            icon={<UsersIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />}
            label={intl.formatMessage(messages.someoneElse)}
            state={intl.formatMessage(messages.saved)}
          >
            {theirs ? (
              <ChangedText before={mine} after={theirs} show="after" />
            ) : (
              intl.formatMessage(messages.cleared)
            )}
          </TextLine>
          <TextLine
            icon={<UserCircleIcon className="size-6 shrink-0 text-muted-foreground" aria-hidden />}
            label={intl.formatMessage(messages.you)}
            state={intl.formatMessage(messages.notSaved)}
          >
            {mine.trim() ? (
              <ChangedText before={mine} after={theirs} show="before" />
            ) : (
              intl.formatMessage(messages.cleared)
            )}
          </TextLine>
          <Box border="top" borderTone="faint" paddingX="1.5u" paddingY="1u">
            <Row spacing="0.5u" wrap="wrap" constrainChildren={false}>
              {canKeepMine ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={disabled}
                  onClick={() => onSave(draftStore.textChange(field, theirs))}
                >
                  <FormattedMessage {...messages.keepMine} />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={disabled}
                onClick={() => draftStore.takeTheirs(issue, field)}
              >
                <FormattedMessage {...messages.takeTheirs} />
              </Button>
            </Row>
          </Box>
        </Box>
      ) : isTaken ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage {...messages.tookTheirs} />
          </Text>
          <Button
            type="button"
            variant="quiet"
            size="xs"
            // The button that was pressed is gone.
            autoFocus
            onClick={() => draftStore.undoTakeTheirs()}
          >
            <FormattedMessage {...messages.undo} />
          </Button>
        </Row>
      ) : null}
    </Box>
  );
});

/** One of the two texts, beside whose it is. */
function TextLine({
  icon,
  label,
  state,
  children,
}: {
  icon: ReactNode;
  label: string;
  state: string;
  children: ReactNode;
}) {
  return (
    <Box border="top" borderTone="faint" paddingX="1.5u" paddingY="1u">
      <Columns spacing="1.5u" alignY="start">
        <Column width="8.5rem">
          <Row spacing="1u" alignY="center">
            {icon}
            <Rows spacing="0">
              <Text size="xsmall" weight="medium" lineClamp={1}>
                {label}
              </Text>
              <Text size="xsmall" tone="subtle" lineClamp={1}>
                {state}
              </Text>
            </Rows>
          </Row>
        </Column>
        <Column>
          <ScrollArea maxHeight="small">
            {/* People write it in their own language, so no language is claimed for it. */}
            <Text dir="auto" lang="" size="small" breakBehavior="anywhere" preserveWhitespace>
              {children}
            </Text>
          </ScrollArea>
        </Column>
      </Columns>
    </Box>
  );
}
