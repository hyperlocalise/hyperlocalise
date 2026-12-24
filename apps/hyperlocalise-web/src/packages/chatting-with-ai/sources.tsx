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
import { CaretDownIcon, BookOpenIcon } from "@phosphor-icons/react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { ComponentProps } from "react";
import { FormattedMessage } from "react-intl";
import { Box } from "@/components/ui/layout/box";
import { Text, TypographyP } from "@/components/ui/typography";

import { sourcesMessages } from "./sources.messages";

export type SourcesProps = ComponentProps<typeof Collapsible>;

/** The pages that an AI reply is based on, under the reply. */
export const Sources = (props: SourcesProps) => (
  <Box paddingBottom="1.5u" textSize="xsmall" textTone="subtle">
    <Collapsible {...props} />
  </Box>
);

export type SourcesTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  count: number;
};

export const SourcesTrigger = ({ count, children, ...props }: SourcesTriggerProps) => (
  <CollapsibleTrigger variant="text" size="xsmall" {...props}>
    {children ?? (
      <>
        <TypographyP weight="medium">
          <FormattedMessage {...sourcesMessages.usedSources} values={{ count }} />
        </TypographyP>
        <CaretDownIcon className="h-4 w-4" />
      </>
    )}
  </CollapsibleTrigger>
);

export type SourcesContentProps = ComponentProps<typeof CollapsibleContent>;

export const SourcesContent = (props: SourcesContentProps) => (
  <CollapsibleContent paddingTop="1.5u" spacing="1u" {...props} />
);

export type SourceProps = ComponentProps<"a">;

export const Source = ({ href, title, children, ...props }: SourceProps) => (
  <a
    className="flex items-center gap-2"
    href={href}
    rel="noopener noreferrer"
    target="_blank"
    {...props}
  >
    {children ?? (
      <>
        <BookOpenIcon className="h-4 w-4" />
        <Text tagName="span" display="block" weight="medium" size="inherit">
          {title}
        </Text>
      </>
    )}
  </a>
);
