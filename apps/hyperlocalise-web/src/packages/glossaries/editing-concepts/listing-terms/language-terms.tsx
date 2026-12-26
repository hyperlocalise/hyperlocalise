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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Table, TableBody } from "@/components/ui/table";
import { Text } from "@/components/ui/typography";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import { TermTableHeader } from "./term-row";

/** The terms of a concept in one language. */
export function LanguageTerms({
  locale,
  isSource,
  onAddTerm,
  children,
}: {
  locale: string;
  isSource: boolean;
  /** Without it, people can't add terms. */
  onAddTerm?: () => void;
  /** The rows of the terms. */
  children: ReactNode;
}) {
  return (
    <Box
      overflow="hidden"
      borderRadius="medium"
      border="standard"
      data-testid={`glossary-concept-locale-${locale}`}
    >
      <Box
        display="flex"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
        textSize="small"
        textWeight="medium"
        background="faint"
      >
        <Text tagName="span" size="inherit">
          <Language locale={locale} />
          {isSource ? " " : null}
          {isSource ? (
            <Badge intent="success" appearance="outline">
              <FormattedMessage {...messages.sourceBadge} />
            </Badge>
          ) : null}
        </Text>
        {onAddTerm ? (
          <Button type="button" size="xs" variant="ghost" onClick={onAddTerm}>
            <PlusIcon />
            <FormattedMessage {...messages.addTerm} />
          </Button>
        ) : null}
      </Box>

      <Table density="compact" minWidth="large" stackBelow="small">
        <TermTableHeader />
        <TableBody>{children}</TableBody>
      </Table>
    </Box>
  );
}
