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
import { useIntl } from "react-intl";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { IssueAssigneePicker } from "./issue-assignee-picker";
import { IssueMarkdownField } from "./issue-markdown-field";
import { issueCustomColumnFieldMessages as messages } from "./issue-custom-column-field.messages";
import { issueSheetColumnValueString } from "./issue-sheet-column-utils";
import type { IssueSheetColumn } from "./issue-sheet-column-types";
import type { AssignableIssueMember } from "./use-assignable-issue-members";
import { issuePropertyControlClassName } from "./issue-property-control";

export function IssueCustomColumnField({
  column,
  value,
  draft,
  emptyValue,
  disabled = false,
  readOnly = false,
  variant,
  members = [],
  membersLoading = false,
  imageUpload = null,
  onDraftChange,
  onCommit,
  onChange,
}: {
  column: IssueSheetColumn;
  value: unknown;
  draft: string;
  emptyValue: string;
  disabled?: boolean;
  /** Shows the value only, for someone who may not change it. */
  readOnly?: boolean;
  variant: "sidebar" | "main";
  members?: AssignableIssueMember[];
  membersLoading?: boolean;
  imageUpload?: { organizationSlug: string; projectId?: string | null } | null;
  onDraftChange: (value: string) => void;
  onCommit: () => void;
  onChange: (value: unknown) => void;
}) {
  const intl = useIntl();
  const currentValue = issueSheetColumnValueString(value);

  const isMainLongText =
    variant === "main" && (column.type === "long_text" || column.type === "enrichment");
  if (readOnly && !isMainLongText) {
    const member = members.find(({ userId }) => userId === currentValue);
    const label =
      column.type === "select"
        ? column.config.options?.find((option) => option.id === currentValue)?.label
        : column.type === "user"
          ? member?.displayName || member?.email
          : currentValue;
    return (
      <TypographyP
        className={cn("leading-5 wrap-break-word", variant === "sidebar" && "px-2")}
        size="small"
        tone="content"
      >
        {label?.trim() ? label : emptyValue}
      </TypographyP>
    );
  }

  if (column.type === "select") {
    const options = column.config.options ?? [];
    const selectItems = options.map((option) => ({
      value: option.id,
      label: option.label,
    }));

    return (
      <Select
        value={currentValue || null}
        items={selectItems}
        onValueChange={(next) => {
          onChange(next ?? "");
        }}
        disabled={disabled}
      >
        <SelectTrigger
          aria-label={column.label}
          {...(variant === "sidebar"
            ? ({ variant: "ghost", size: "sm", width: "full" } as const)
            : ({ width: "xl" } as const))}
        >
          <SelectValue placeholder={emptyValue} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id} label={option.label}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (column.type === "user") {
    const selectedMember = members.find((member) => member.userId === currentValue);
    return (
      <IssueAssigneePicker
        value={currentValue || null}
        currentLabel={selectedMember ? selectedMember.displayName || selectedMember.email : null}
        members={members}
        isLoading={membersLoading}
        disabled={disabled}
        size={variant === "sidebar" ? "ghost" : "default"}
        triggerClassName={
          variant === "sidebar" ? cn(issuePropertyControlClassName, "ms-0 my-0") : undefined
        }
        onChange={(assigneeUserId) => {
          onChange(assigneeUserId ?? "");
        }}
      />
    );
  }

  if (column.type === "long_text" || column.type === "enrichment") {
    const placeholder =
      column.type === "enrichment"
        ? intl.formatMessage(messages.enrichmentPlaceholder)
        : intl.formatMessage(messages.addNotePlaceholder);

    if (variant === "main") {
      return (
        <IssueMarkdownField
          value={draft}
          onChange={onDraftChange}
          onCommit={onCommit}
          disabled={disabled}
          readOnly={readOnly}
          placeholder={placeholder}
          emptyMessage={intl.formatMessage(messages.emptyLongText)}
          ariaLabel={column.label}
          imageUpload={imageUpload}
        />
      );
    }

    return (
      <Textarea
        value={draft}
        onChange={(event) => onDraftChange(event.currentTarget.value)}
        onBlur={onCommit}
        disabled={disabled}
        placeholder={placeholder}
        rows={3}
        className="min-h-20 border-transparent bg-transparent px-2 shadow-none hover:bg-accent-muted focus-visible:border-ring focus-visible:bg-accent-muted"
      />
    );
  }

  return (
    <Input
      value={draft}
      onChange={(event) => onDraftChange(event.currentTarget.value)}
      onBlur={onCommit}
      disabled={disabled}
      placeholder={emptyValue}
      variant={variant === "sidebar" ? "inline" : "default"}
      className={cn(
        variant === "sidebar" && "w-full px-2 text-start hover:bg-accent-muted",
        variant === "main" ? "w-full" : "max-w-full",
      )}
    />
  );
}
