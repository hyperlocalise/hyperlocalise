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
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, BookOpenTextIcon } from "@phosphor-icons/react";

import type { GlossaryConceptRecord } from "@/lib/glossary/glossary-api.schema";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Text, TypographyH1 } from "@/components/ui/typography";
import { selectGlossaryPrimaryTerm, type GlossaryTermStatus } from "@/lib/glossary/glossary";

import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import { GlossaryLoadError } from "./glossary-load-error";
import { useGlossary } from "./use-glossary";

function ProviderGlossaryDetailSkeleton() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6" aria-busy="true">
      <Skeleton height={12} width={96} className="max-w-full" />
      <Skeleton height={4} width="full" className="max-w-2xl" />
      <Skeleton shape="control" height={48} width="full" />
    </main>
  );
}

export function ProviderGlossaryDetail({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const { client: goSvcClient } = useGoSvcClient();
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;
  const conceptHref = (id: string) => `${glossaryHref}/concepts/${id}`;
  const { glossaryQuery, glossary, glossaryLoadFailed, isLiveCrowdin, sourceLanguage } =
    useGlossary({
      organizationSlug,
      glossaryId,
      canManageGlossaries,
    });
  const conceptsQuery = useQuery({
    queryKey: ["provider-glossary-concepts", organizationSlug, glossaryId],
    enabled: isLiveCrowdin,
    queryFn: async () => {
      try {
        const body = await goSvcClient.glossary.concepts.list(organizationSlug, glossaryId);
        return body.concepts as unknown as GlossaryConceptRecord[];
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadConceptsFailed)), {
          cause: error,
        });
      }
    },
  });

  if (glossaryQuery.isLoading || conceptsQuery.isLoading) {
    return <ProviderGlossaryDetailSkeleton />;
  }
  if (glossaryLoadFailed) {
    return (
      <main className="mx-auto w-full max-w-7xl py-8" data-testid="page-provider-glossary">
        <GlossaryLoadError
          title={messages.loadGlossaryFailed}
          error={glossaryQuery.error}
          onRetry={() => void glossaryQuery.refetch()}
          isRetrying={glossaryQuery.isFetching}
        />
      </main>
    );
  }
  if (!glossary) {
    return (
      <Text className="py-8" size="small" tone="subtle">
        <FormattedMessage {...messages.notFound} />
      </Text>
    );
  }

  return (
    <main
      className="mx-auto flex w-full max-w-7xl flex-col gap-6"
      data-testid="page-provider-glossary"
    >
      <Rows tagName="section" spacing="1.5u">
        <div>
          <Button
            nativeButton={false}
            render={<OrgNavLink href={`/org/${organizationSlug}/glossaries`} />}
            variant="quiet"
            size="sm"
            className="-ms-2"
          >
            <ArrowLeftIcon data-icon="inline-start" />
            <FormattedMessage {...messages.backToList} />
          </Button>
        </div>
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <BookOpenTextIcon className="size-5 text-muted-foreground" />
          <Badge variant="outline">
            <FormattedMessage {...messages.sourceProvider} />
          </Badge>
          {glossary.languages.map((language) => (
            <Badge key={language.locale} variant="outline">
              {language.name} <span className="ms-1 text-2xs opacity-70">{language.locale}</span>
            </Badge>
          ))}
        </Row>
        <TypographyH1 className="text-3xl md:text-4xl" weight="bold" wrapStyle="balance">
          {glossary.name}
        </TypographyH1>
        <Text className="max-w-3xl leading-6" size="small" tone="subtle">
          {glossary.description || intl.formatMessage(messages.descriptionFallback)}
        </Text>
      </Rows>

      {isLiveCrowdin ? (
        <Box
          tagName="section"
          display="grid"
          spacing="2u"
          borderRadius="medium"
          border="standard"
          padding="2u"
        >
          <div>
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.conceptsTitle} />
            </Text>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.providerReadOnly} />
            </Text>
          </div>
          {conceptsQuery.isError ? (
            <GlossaryLoadError
              title={messages.loadConceptsFailed}
              error={conceptsQuery.error}
              onRetry={() => void conceptsQuery.refetch()}
              isRetrying={conceptsQuery.isFetching}
            />
          ) : (
            <Box overflow="scrollX" borderRadius="medium" border="standard">
              <table className="w-full min-w-[640px] text-start text-sm">
                <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">{sourceLanguage.name}</th>
                    <th className="px-3 py-2">
                      <FormattedMessage {...messages.definitionLabel} />
                    </th>
                    <th className="px-3 py-2">
                      <FormattedMessage {...messages.subjectLabel} />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(conceptsQuery.data ?? []).map((concept) => {
                    const primary = selectGlossaryPrimaryTerm(
                      concept.terms.map((term) => ({
                        id: term.id,
                        locale: term.locale,
                        text: term.term,
                        status: term.status as GlossaryTermStatus,
                      })),
                      glossary.sourceLocale,
                    );
                    return (
                      <tr
                        key={concept.id}
                        className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/20"
                        onClick={() => router.push(conceptHref(concept.id))}
                      >
                        <td className="px-3 py-3 font-medium">
                          <Link
                            href={conceptHref(concept.id)}
                            className="hover:underline"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {primary?.text ?? concept.primaryTerm}
                          </Link>
                        </td>
                        <td className="max-w-xs truncate px-3 py-3 text-muted-foreground">
                          {concept.definition || "—"}
                        </td>
                        <td className="px-3 py-3 text-muted-foreground">
                          {concept.subject || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Box>
          )}
        </Box>
      ) : (
        <Box tagName="section" borderRadius="medium" border="standard" padding="2u">
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.providerReadOnly} />
          </Text>
        </Box>
      )}
    </main>
  );
}
