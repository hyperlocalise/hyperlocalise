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
import type { Icon } from "@phosphor-icons/react";
import { ArrowUpRightIcon, CodeIcon, RocketLaunchIcon, TranslateIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Title, TypographyP } from "@/components/ui/typography";
import { rewriteAppLocalePath } from "@/lib/app-i18n/rewrite-app-locale-path";
import { useAppLocale } from "@/lib/app-i18n/use-app-locale";
import { cn } from "@/lib/primitives/cn";

import {
  useCasePagesBySlug,
  type UseCasePageContent,
  type UseCasePersona,
} from "./use-case-page-content";
import { useCasePageMessages, type UseCaseMessageKey } from "./use-case-page-content.messages";

type PersonaDefinition = {
  id: UseCasePersona;
  icon: Icon;
  tagKey: UseCaseMessageKey;
  nameKey: UseCaseMessageKey;
  descriptionKey: UseCaseMessageKey;
  /** Use cases this persona cares about, most relevant first. Lists may overlap. */
  slugs: string[];
};

const PERSONAS: PersonaDefinition[] = [
  {
    id: "localisation-manager",
    icon: TranslateIcon,
    tagKey: "personaLocalisationManagerLabel",
    nameKey: "personaLocalisationManagerName",
    descriptionKey: "personaLocalisationManagerDescription",
    slugs: [
      "localisation-operations",
      "localisation-quality-monitoring",
      "help-center-localisation",
    ],
  },
  {
    id: "international-growth",
    icon: RocketLaunchIcon,
    tagKey: "personaGrowthLabel",
    nameKey: "personaGrowthName",
    descriptionKey: "personaGrowthDescription",
    slugs: [
      "market-entry",
      "marketing-localisation",
      "video-localisation",
      "ad-creative-localisation",
      "market-experimentation",
    ],
  },
  {
    id: "developer",
    icon: CodeIcon,
    tagKey: "personaDeveloperLabel",
    nameKey: "personaDeveloperName",
    descriptionKey: "personaDeveloperDescription",
    slugs: [
      "github-release-localisation",
      "localisation-cli-and-api",
      "localisation-for-ai-coding-agents",
    ],
  },
];

const PERSONAS_BY_ID = Object.fromEntries(
  PERSONAS.map((persona) => [persona.id, persona]),
) as Record<UseCasePersona, PersonaDefinition>;

function Message({ messageKey }: { messageKey: UseCaseMessageKey }) {
  return <FormattedMessage {...useCasePageMessages[messageKey]} />;
}

export function UseCasePersonaTag({ persona }: { persona: UseCasePersona }) {
  return <Message messageKey={PERSONAS_BY_ID[persona].tagKey} />;
}

export function UseCasePersonaSection({ page: current }: { page: UseCasePageContent }) {
  const locale = useAppLocale();
  return (
    <div>
      <div className="max-w-3xl pb-2">
        <Title weight="medium" tagName="h2" typographyRole="marketing-subsection">
          <Message messageKey="personaSectionTitle" />
        </Title>
      </div>
      <TypographyP maxWidth="42rem" tone="subtlest">
        <Message messageKey="personaSectionDescription" />
      </TypographyP>
      <div className="mt-10 grid gap-10 lg:grid-cols-3">
        {PERSONAS.map(({ id, icon: Icon, nameKey, descriptionKey, slugs }) => (
          <div key={id}>
            <Icon aria-hidden className="mb-4 size-6 text-primary" />
            <Title weight="medium" tagName="h3" typographyRole="marketing-item">
              <Message messageKey={nameKey} />
            </Title>
            <Box paddingTop="1u">
              <TypographyP tone="subtlest">
                <Message messageKey={descriptionKey} />
              </TypographyP>
            </Box>
            <ul className="mt-6 divide-y border-t">
              {slugs.map((slug) => {
                const page = useCasePagesBySlug[slug];
                const active = slug === current.slug;
                return (
                  <li key={slug}>
                    <Link
                      href={rewriteAppLocalePath(`/use-cases/${slug}`, locale)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-3 py-3 hover:text-primary",
                        active && "text-primary",
                      )}
                    >
                      <TypographyP tagName="span" weight="medium">
                        <Message messageKey={page.labelKey} />
                      </TypographyP>
                      {active ? (
                        <TypographyP tagName="span" tone="subtlest" size="small">
                          <Message messageKey="personaCurrentPage" />
                        </TypographyP>
                      ) : (
                        <ArrowUpRightIcon aria-hidden className="size-4 shrink-0" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
