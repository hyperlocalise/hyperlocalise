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
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { guidelineDocumentAssignmentsQueryKey } from "./guideline-document-assignments";
import { guidelineDocumentsQueryKey } from "./guideline-documents";
import { guidelineProjectDocumentPickerMessages as messages } from "./guideline-project-document-picker.messages";

/** Org-wide guidelines that can be attached to a project (not global, not already assigned). */
export function assignableGuidelinesForProject(
  documents: GuidelineDocument[],
  assignments: Map<string, string[]>,
  projectId: string,
): GuidelineDocument[] {
  return documents.filter((document) => {
    if (document.isGlobal) {
      return false;
    }
    if (document.projectId != null) {
      return false;
    }
    const projectIds = assignments.get(document.id) ?? [];
    return !projectIds.includes(projectId);
  });
}

export function GuidelineProjectDocumentPicker({
  organizationSlug,
  projectId,
  placement = "footer",
  onAssigned,
}: {
  organizationSlug: string;
  projectId: string;
  /** `inline` sits under the empty state; `footer` follows a non-empty list. */
  placement?: "footer" | "inline";
  /** Once the list has the guideline. */
  onAssigned: (documentId: string) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [selected, setSelected] = useState("");

  const documentsQuery = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, undefined, { signal }),
  });
  const assignmentsQuery = useQuery({
    queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
  });

  const assignments = useMemo(
    () =>
      new Map(
        (assignmentsQuery.data?.assignments ?? []).map(
          (entry) => [entry.documentId, entry.projectIds] as const,
        ),
      ),
    [assignmentsQuery.data],
  );

  const available = useMemo(
    () =>
      assignableGuidelinesForProject(documentsQuery.data ?? [], assignments, projectId).sort(
        (a, b) => a.title.localeCompare(b.title),
      ),
    [assignments, documentsQuery.data, projectId],
  );

  const failure = useFailureNotice();
  const attach = useMutation({
    onMutate: failure.clear,
    mutationFn: (documentId: string) =>
      client.guidelines.attachDocumentProject(organizationSlug, documentId, projectId),
    onSuccess: async (_data, documentId) => {
      setSelected("");
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
        }),
        queryClient.invalidateQueries({
          queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
        }),
      ]);
      onAssigned(documentId);
    },
    onError: (error) =>
      failure.show(intl.formatMessage(messages.assignFailed), goSvcErrorMessage(error, "")),
  });

  const selectedTitle = selected
    ? (available.find((document) => document.id === selected)?.title ?? selected)
    : null;

  if (loading || documentsQuery.isPending || assignmentsQuery.isPending) {
    return <Skeleton height={20} width="full" />;
  }
  if (available.length === 0) {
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
            {available.map((document) => (
              <SelectItem key={document.id} value={document.id} label={document.title}>
                {document.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          disabled={!selected || attach.isPending}
          onClick={() => attach.mutate(selected)}
        >
          <FormattedMessage {...messages.assign} />
        </Button>
      </Box>
      {failure.notice}
    </Box>
  );
}
