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
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import { type ComponentProps, useMemo } from "react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";

import { issueTypeLabel, issueTypeValues, type IssueTypeValue } from "./issue-detail-utils";

const ISSUE_TYPE_DOT_TONE: Record<IssueTypeValue, StatusDotTone> = {
  general_question: "category-1",
  translation_mistake: "category-3",
  context_request: "category-2",
  source_mistake: "category-4",
  glossary_violation: "category-5",
  qa_failure: "category-7",
};

export function IssueTypeDot({ type, size }: { type: string; size?: "small" | "medium" }) {
  return <StatusDot tone={ISSUE_TYPE_DOT_TONE[type as IssueTypeValue] ?? "neutral"} size={size} />;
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
          <Badge variant="outline">
            <IssueTypeDot type={value} size="small" />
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
