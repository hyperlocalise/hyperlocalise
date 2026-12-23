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
import type { ReactNode } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

export type MarketingMockUseCase = {
  id: string;
  title: string;
  description: string;
};

export function MarketingMockUseCaseSelector({
  eyebrow,
  headline,
  useCases,
  activeId,
  onSelect,
  cta,
}: {
  eyebrow: MessageDescriptor;
  headline: MessageDescriptor;
  useCases: readonly MarketingMockUseCase[];
  activeId: string;
  onSelect: (id: string) => void;
  cta?: ReactNode;
}) {
  return (
    <Box
      display="flex"
      height="full"
      flexDirection="column"
      alignX="spaceBetween"
      paddingX="3u"
      paddingY="2.5u"
    >
      <Rows spacing="3u">
        <Rows spacing="1u">
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            <FormattedMessage {...eyebrow} />
          </p>
          <h3 className="font-heading text-xl leading-snug font-semibold tracking-normal text-foreground sm:text-2xl">
            <FormattedMessage {...headline} />
          </h3>
        </Rows>
        <Rows spacing="1u">
          {useCases.map((useCase) => (
            <button
              key={useCase.id}
              type="button"
              onClick={() => onSelect(useCase.id)}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-sm border px-4 py-3.5 text-start transition-colors duration-200",
                useCase.id === activeId
                  ? "border-primary-border bg-primary-muted"
                  : "border-transparent hover:border-border/60 hover:bg-muted/30",
              )}
            >
              <div
                className={cn(
                  "mt-1 w-0.5 self-stretch rounded-full transition-colors duration-200",
                  useCase.id === activeId ? "bg-primary-solid" : "bg-transparent",
                )}
              />
              <Box minWidth="0">
                <p
                  className={cn(
                    "text-sm leading-snug font-semibold transition-colors",
                    useCase.id === activeId ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {useCase.title}
                </p>
                <p
                  className={cn(
                    "mt-0.5 text-xs leading-relaxed transition-colors",
                    useCase.id === activeId ? "text-muted-foreground" : "text-muted-foreground/50",
                  )}
                >
                  {useCase.description}
                </p>
              </Box>
            </button>
          ))}
        </Rows>
      </Rows>

      {cta ? <div className="mt-4 flex items-center">{cta}</div> : null}
    </Box>
  );
}
