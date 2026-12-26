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
import { GlossariesIcon } from "@/components/ui/app-icons";
import { PageHeader } from "@/components/ui/page-header";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";

import type { GlossaryConceptRecord } from "@/lib/glossary/glossary-api.schema";
import { LoadError } from "@/components/ui/load-error";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { LockedNote } from "@/components/ui/locked";
import { ProviderConceptTable } from "@/packages/glossaries/browsing-concepts/provider-concept-table";
import { selectGlossaryPrimaryTerm } from "@/lib/glossary/glossary-primary-term";
import { type GlossaryTermStatus } from "@/lib/glossary/glossary-term-properties";

import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import { glossaryConceptListMessages } from "@/packages/glossaries/browsing-concepts/glossary-concept-list.messages";
import { useGlossary } from "./use-glossary";

function ProviderGlossaryDetailSkeleton() {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      aria-busy="true"
    >
      <Skeleton height={12} width={96} maxWidth="full" />
      <Skeleton height={4} width="full" maxWidth={168} />
      <Skeleton shape="control" height={48} width="full" />
    </Box>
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
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="page"
        paddingY="4u"
        data-testid="page-provider-glossary"
      >
        <LoadError
          title={<FormattedMessage {...messages.loadGlossaryFailed} />}
          description={glossaryQuery.error?.message}
          onRetry={() => void glossaryQuery.refetch()}
          retrying={glossaryQuery.isFetching}
        />
      </Box>
    );
  }
  if (!glossary) {
    return (
      <Box paddingY="4u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.notFound} />
        </Text>
      </Box>
    );
  }

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="page"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-provider-glossary"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToList} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/glossaries`} />,
        }}
        icon={GlossariesIcon}
        title={glossary.name}
        badge={
          <Badge variant="outline">
            <FormattedMessage {...messages.sourceProvider} />
          </Badge>
        }
        description={glossary.description || intl.formatMessage(messages.descriptionFallback)}
        meta={
          <>
            {glossary.languages.map((language) => (
              <Badge key={language.locale} variant="outline">
                <Language locale={language.locale} />
              </Badge>
            ))}
          </>
        }
      />

      {isLiveCrowdin ? (
        <Box
          tagName="section"
          display="grid"
          spacing="2u"
          borderRadius="medium"
          border="standard"
          padding="2u"
        >
          <Box>
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...glossaryConceptListMessages.conceptsTitle} />
            </Text>
            <LockedNote kind="viewOnly">
              <FormattedMessage {...messages.providerReadOnly} />
            </LockedNote>
          </Box>
          {conceptsQuery.isError ? (
            <LoadError
              title={<FormattedMessage {...messages.loadConceptsFailed} />}
              description={conceptsQuery.error?.message}
              onRetry={() => void conceptsQuery.refetch()}
              retrying={conceptsQuery.isFetching}
            />
          ) : (
            <ProviderConceptTable
              concepts={(conceptsQuery.data ?? []).map((concept) => ({
                id: concept.id,
                primaryTerm:
                  selectGlossaryPrimaryTerm(
                    concept.terms.map((term) => ({
                      id: term.id,
                      locale: term.locale,
                      text: term.term,
                      status: term.status as GlossaryTermStatus,
                    })),
                    glossary.sourceLocale,
                  )?.text ?? concept.primaryTerm,
                definition: concept.definition,
                subject: concept.subject,
              }))}
              sourceLocale={sourceLanguage.locale}
              renderConceptLink={(conceptId, props) => (
                <Link href={conceptHref(conceptId)} {...props} />
              )}
              onOpen={(conceptId) => router.push(conceptHref(conceptId))}
            />
          )}
        </Box>
      ) : (
        <Box tagName="section" borderRadius="medium" border="standard" padding="2u">
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.providerReadOnly} />
          </LockedNote>
        </Box>
      )}
    </Box>
  );
}
