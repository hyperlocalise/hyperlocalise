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
import { type ComponentProps, useMemo } from "react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { cn } from "@/lib/primitives/cn";

import { issueTypeLabel, issueTypeValues, type IssueTypeValue } from "./issue-detail-utils";

const ISSUE_TYPE_DOT_CLASS_NAME: Record<IssueTypeValue, string> = {
  general_question: "bg-category-1-solid",
  translation_mistake: "bg-category-3-solid",
  context_request: "bg-category-2-solid",
  source_mistake: "bg-category-4-solid",
  glossary_violation: "bg-category-5-solid",
  qa_failure: "bg-category-7-solid",
};

export function IssueTypeDot({ type, className }: { type: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        ISSUE_TYPE_DOT_CLASS_NAME[type as IssueTypeValue] ?? "bg-muted-foreground",
        className,
      )}
    />
  );
}

export function IssueTypePicker({
  value,
  onValueChange,
  disabled = false,
  variant = "outline",
  showIcon = true,
  appearance = "badge",
  "aria-label": ariaLabel,
}: {
  value: IssueTypeValue;
  onValueChange: (value: IssueTypeValue) => void;
  disabled?: boolean;
  variant?: ComponentProps<typeof SelectTrigger>["variant"];
  showIcon?: boolean;
  appearance?: "badge" | "plain";
  "aria-label"?: string;
}) {
  const intl = useIntl();
  const items = useMemo(
    () =>
      issueTypeValues.map((issueType) => ({
        value: issueType,
        label: issueTypeLabel(intl, issueType),
      })),
    [intl],
  );

  return (
    <Select
      value={value}
      items={items}
      onValueChange={(next) => {
        if (next && issueTypeValues.includes(next as IssueTypeValue)) {
          onValueChange(next as IssueTypeValue);
        }
      }}
      disabled={disabled}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        showIcon={showIcon}
        variant={variant}
        size="sm"
        width={variant === "ghost" ? "full" : "fit"}
      >
        {appearance === "plain" ? (
          <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
            <IssueTypeDot type={value} />
            <Text tagName="span" lineClamp={1} size="inherit">
              {issueTypeLabel(intl, value)}
            </Text>
          </Row>
        ) : (
          <Badge variant="outline" className="gap-1.5">
            <IssueTypeDot type={value} className="size-1.5" />
            {issueTypeLabel(intl, value)}
          </Badge>
        )}
      </SelectTrigger>
      <SelectContent>
        {items.map((type) => (
          <SelectItem key={type.value} value={type.value} label={type.label}>
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              <IssueTypeDot type={type.value} />
              {type.label}
            </Row>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export type { IssueTypeValue };
