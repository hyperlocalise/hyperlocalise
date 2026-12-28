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
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useAppShellBreadcrumbAppend } from "@/components/app-shell/store/use-app-shell-breadcrumb";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Text } from "@/components/ui/typography";
import type {
  GlossaryConceptRecord,
  GlossaryTermPageResponse,
} from "@/lib/glossary/glossary-api.schema";
import { glossaryPictureUrl } from "@/packages/glossaries/showing-pictures/glossary-picture";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { availableTermLocales } from "@/packages/glossaries/editing-concepts/available-term-locales";
import { GlossaryConceptEditor } from "@/packages/glossaries/editing-concepts/glossary-concept-editor";
import { glossaryConceptEditorMessages as editorMessages } from "@/packages/glossaries/editing-concepts/glossary-concept-editor.messages";
import { GlossaryConceptSkeleton } from "@/packages/glossaries/editing-concepts/glossary-concept-skeleton";
import { GlossaryConceptStore } from "@/packages/glossaries/editing-concepts/glossary-concept-store";

import { useUnsavedChangesLeaveGuard } from "../../../_components/unsaved-changes-leave-guard";
import { glossaryDetailPageContentMessages as messages } from "./glossary-detail-page-content.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";
import { useGlossary } from "./use-glossary";

type GlossaryConceptDetailProps = {
  organizationSlug: string;
  glossaryId: string;
  /** "new" for a concept that is not saved yet. */
  conceptId: string;
  canManageGlossaries: boolean;
};

/** `GlossaryConceptEditor` with one concept of a glossary, which it loads and saves. */
export function GlossaryConceptDetail(props: GlossaryConceptDetailProps) {
  // Another concept starts without the changes made to this one.
  const key = `${props.organizationSlug}/${props.glossaryId}/${props.conceptId}`;
  return <ConceptDetail key={key} {...props} />;
}

const ConceptDetail = observer(function ConceptDetail({
  organizationSlug,
  glossaryId,
  conceptId,
  canManageGlossaries,
}: GlossaryConceptDetailProps) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [store] = useState(() => new GlossaryConceptStore({ creating: conceptId === "new" }));
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;
  const conceptHref = (id: string) => `${glossaryHref}/concepts/${id}`;
  const {
    glossaryQuery,
    glossary,
    glossaryLoadFailed,
    canContribute,
    canReview,
    isNative,
    isConceptGlossary,
    sourceLanguage,
  } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });

  const isCreatingConcept = store.isCreatingConcept;
  const locales = availableTermLocales();
  const conceptQuery = useQuery({
    queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
    enabled: Boolean(isConceptGlossary) && !isCreatingConcept,
    queryFn: async ({ signal }) => {
      const body = await goSvcClient.glossary.concepts.get(
        organizationSlug,
        glossaryId,
        conceptId,
        { includeTerms: false },
        { signal },
      );
      return body.concept as unknown as GlossaryConceptRecord;
    },
  });
  const conceptRecord = conceptQuery.data ?? null;
  const termsQuery = useQuery({
    queryKey: [
      "glossary-concept-terms-page",
      organizationSlug,
      glossaryId,
      conceptId,
      store.termCursor,
      store.languageFilter,
    ],
    enabled: Boolean(conceptRecord) && !isCreatingConcept,
    queryFn: async ({ signal }) => {
      const locale = store.resolvedTermLocaleFilter(locales);
      return (await goSvcClient.glossary.terms.page(
        organizationSlug,
        glossaryId,
        conceptId,
        {
          limit: 50,
          sort: "locale",
          sortDir: "asc",
          includeArchived: false,
          ...(store.termCursor ? { cursor: store.termCursor } : {}),
          ...(locale ? { locale } : {}),
        },
        { signal },
      )) as unknown as GlossaryTermPageResponse;
    },
    placeholderData: (previous) => previous,
  });
  const selectedConcept = store.selectedConcept;
  useEffect(() => {
    store.setSourceLocale(sourceLanguage.locale);
    if (store.isCreatingConcept) store.initializeNewConcept(sourceLanguage.locale);
  }, [store, sourceLanguage.locale]);

  useEffect(() => {
    if (!conceptRecord) return;
    store.hydrateFromServer({ ...conceptRecord, terms: termsQuery.data?.terms ?? [] });
  }, [store, conceptRecord, termsQuery.data?.terms]);

  const sourceTermText = store.sourceTermText;
  const conceptName = isCreatingConcept
    ? intl.formatMessage(editorMessages.addConcept)
    : sourceTermText || conceptId;

  useAppShellBreadcrumbAppend({
    id: "glossary-concept-detail",
    label: conceptName,
    isLoading:
      glossaryQuery.isLoading || (!isCreatingConcept && conceptQuery.isLoading && !sourceTermText),
  });

  const invalidateConcept = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts", organizationSlug, glossaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["glossary-concepts-page", organizationSlug, glossaryId],
      }),
      queryClient.invalidateQueries({
        queryKey: ["provider-glossary-concepts", organizationSlug, glossaryId],
      }),
      invalidateGlossaryContents(queryClient, organizationSlug, glossaryId),
      queryClient.invalidateQueries({
        queryKey: ["glossary-concept", organizationSlug, glossaryId, conceptId],
      }),
    ]);
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.hasUnsavedChanges);

  const saveConcept = async () => {
    const { concepts } = goSvcClient.glossary;
    let saved: GlossaryConceptRecord;
    try {
      const body = isCreatingConcept
        ? await concepts.create(organizationSlug, glossaryId, store.buildCreateBody())
        : await concepts.update(organizationSlug, glossaryId, conceptId, store.buildUpdateBody());
      saved = body.concept as unknown as GlossaryConceptRecord;
    } catch (error) {
      const fallback = intl.formatMessage(editorMessages.saveConceptFailed);
      throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
    }
    await invalidateConcept();
    store.applySavedConcept(saved);
    if (!isCreatingConcept) return;
    leaveTo(conceptHref(saved.id));
    // oxlint-disable-next-line hyperlocalise/no-success-toast -- The new page shows the concept, not that a manager must approve it.
    if (!canReview) toast.success(intl.formatMessage(editorMessages.conceptSentForReview));
  };

  const uploadPicture = async (picture: File) => {
    try {
      return await goSvcClient.glossary.uploadPicture(organizationSlug, glossaryId, picture);
    } catch (error) {
      const fallback = intl.formatMessage(editorMessages.addPictureFailed);
      throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
    }
  };

  const deleteConcept = async () => {
    try {
      await goSvcClient.glossary.concepts.delete(organizationSlug, glossaryId, conceptId);
    } catch (error) {
      const fallback = intl.formatMessage(editorMessages.deleteConceptFailed);
      throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
    }
    await invalidateConcept();
    leaveTo(glossaryHref);
    // oxlint-disable-next-line hyperlocalise/no-success-toast -- The page closes with it.
    toast.success(intl.formatMessage(editorMessages.conceptDeleted));
  };

  if (glossaryQuery.isLoading || (!isCreatingConcept && conceptQuery.isLoading))
    return <GlossaryConceptSkeleton />;
  if (glossaryLoadFailed) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadGlossaryFailed} />}
        description={glossaryQuery.error?.message}
        onRetry={() => void glossaryQuery.refetch()}
        retrying={glossaryQuery.isFetching}
      />
    );
  }
  const conceptNotFound =
    conceptQuery.error instanceof GoSvcClientError && conceptQuery.error.status === 404;
  if (
    !glossary ||
    (!isCreatingConcept && (conceptNotFound || (conceptQuery.isSuccess && !selectedConcept)))
  ) {
    return (
      <Box paddingY="4u">
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.notFound} />
        </Text>
      </Box>
    );
  }
  if (!isCreatingConcept && conceptQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadConceptsFailed} />}
        description={conceptQuery.error?.message}
        onRetry={() => void conceptQuery.refetch()}
        retrying={conceptQuery.isFetching}
      />
    );
  }

  const termsPage = termsQuery.data;
  return (
    <>
      <GlossaryConceptEditor
        store={store}
        conceptName={conceptName}
        sourceLocale={sourceLanguage.locale}
        locales={locales}
        matchingDefaults={{
          caseSensitive: glossary.defaultCaseSensitive ?? false,
          includeWordForms: glossary.defaultIncludeWordForms ?? true,
        }}
        canContribute={canContribute}
        historyLink={
          !isCreatingConcept && isNative ? (
            <OrgNavLink href={`${conceptHref(conceptId)}/history`} />
          ) : undefined
        }
        termsPage={
          termsPage && {
            returned: termsPage.pagination.returned,
            total: termsPage.total,
            hasMore: termsPage.pagination.hasMore,
            nextCursor: termsPage.nextCursor ?? null,
            loading: termsQuery.isFetching,
          }
        }
        pictureUrl={(fileId) => glossaryPictureUrl(organizationSlug, fileId)}
        onUploadPicture={isNative ? uploadPicture : undefined}
        onCancel={() => router.push(glossaryHref)}
        onSave={saveConcept}
        onDelete={deleteConcept}
      />
      {leaveGuardDialog}
    </>
  );
});
