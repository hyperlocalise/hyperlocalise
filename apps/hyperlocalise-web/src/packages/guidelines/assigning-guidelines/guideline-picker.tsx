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
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { guidelinePickerMessages as messages } from "./guideline-picker.messages";

/** Gives one of the workspace's guidelines to a project. Shows nothing when none is left. */
export function GuidelinePicker({
  guidelines,
  loading,
  placement = "footer",
  onAssign,
  onAssigned,
}: {
  /** The ones that can be assigned, in the order to show them. */
  guidelines: { id: string; title: string }[];
  loading: boolean;
  /** `inline` sits under the empty state; `footer` follows a non-empty list. */
  placement?: "footer" | "inline";
  /** Over once the list has the guideline. */
  onAssign: (guidelineId: string) => Promise<void>;
  onAssigned: (guidelineId: string) => void;
}) {
  const intl = useIntl();
  const [selected, setSelected] = useState("");
  const failure = useFailureNotice();
  const assign = useAction({
    onStart: failure.clear,
    run: onAssign,
    onDone: (_result, guidelineId) => {
      setSelected("");
      onAssigned(guidelineId);
    },
    onFail: (_guidelineId, error) => failure.show(intl.formatMessage(messages.assignFailed), error),
  });

  const selectedTitle = selected
    ? (guidelines.find((guideline) => guideline.id === selected)?.title ?? selected)
    : null;

  if (loading) {
    return <Skeleton height={20} width="full" />;
  }
  if (guidelines.length === 0) {
    return null;
  }

  const showSectionHeader = placement === "footer";

  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      border={placement === "footer" ? "top" : undefined}
      paddingTop={placement === "footer" ? "2u" : undefined}
    >
      {showSectionHeader ? (
        <Rows spacing="0.5u">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.sectionTitle} />
          </Text>
          <TypographyP maxWidth="42rem" size="small" tone="subtle" lineHeight="loose">
            <FormattedMessage {...messages.sectionDescription} />
          </TypographyP>
        </Rows>
      ) : null}
      <Box
        display="flex"
        flexWrap="wrap"
        alignY="center"
        spacing="1u"
        borderRadius="panel"
        border="standard"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Select value={selected} onValueChange={(value) => setSelected(value ?? "")}>
          <SelectTrigger aria-label={intl.formatMessage(messages.selectGuideline)} width="lg">
            {selectedTitle ? (
              <Text tagName="span" lineClamp={1} size="inherit">
                {selectedTitle}
              </Text>
            ) : (
              <SelectValue placeholder={intl.formatMessage(messages.selectGuideline)} />
            )}
          </SelectTrigger>
          <SelectContent>
            {guidelines.map((guideline) => (
              <SelectItem key={guideline.id} value={guideline.id} label={guideline.title}>
                {guideline.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          disabled={!selected || assign.isPending}
          onClick={() => assign.start(selected)}
        >
          <FormattedMessage {...messages.assign} />
        </Button>
      </Box>
      {failure.notice}
    </Box>
  );
}
