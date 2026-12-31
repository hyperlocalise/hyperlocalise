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
import { observer } from "mobx-react-lite";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter } from "next/navigation";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GuidelineUploadForm } from "@/packages/guidelines/adding-guidelines/guideline-upload-form";
import { GuidelineUploadStore } from "@/packages/guidelines/adding-guidelines/guideline-upload-store";

import {
  guidelineAssignmentsQueryKey,
  rememberAddedGuidelines,
  useUploadGuideline,
} from "../../_components/guideline-documents";
import { WorkspaceGuidelineTextDialog } from "../../_components/workspace-guideline-text-dialog";
import { WorkspaceNotionPageDialog } from "../../_components/workspace-notion-page-dialog";
import { guidelineUploadContentMessages as messages } from "./guideline-upload-content.messages";

/** Adds guidelines, gives them to the chosen projects and goes back to the list. */
export const GuidelineUploadContent = observer(function GuidelineUploadContent({
  organizationSlug,
  initialProjectId,
  backHref,
}: {
  organizationSlug: string;
  /** The project whose page people come from. */
  initialProjectId?: string;
  backHref: string;
}) {
  const [store] = useState(() => new GuidelineUploadStore(initialProjectId));
  const router = useRouter();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const upload = useUploadGuideline(organizationSlug);

  const projectsQuery = useQuery({
    queryKey: ["guideline-upload-projects", organizationSlug],
    enabled: !loading,
    queryFn: async ({ signal }) => {
      const body = await client.project.list(organizationSlug, { signal });
      return [...body.projects].sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  const localeSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const project of projectsQuery.data ?? []) {
      for (const locale of project.targetLocales ?? []) set.add(locale);
      if (project.sourceLocale) set.add(project.sourceLocale);
    }
    return [...set].sort();
  }, [projectsQuery.data]);

  const invalidateGuidelineLists = () => {
    void queryClient.invalidateQueries({
      queryKey: ["guideline-documents", organizationSlug],
    });
    void queryClient.invalidateQueries({
      queryKey: guidelineAssignmentsQueryKey(organizationSlug),
    });
  };

  const attachRun = useBulkRun<"attach">();
  // Set once the guideline is saved: sending the form again would save it twice.
  const [isSaved, setIsSaved] = useState(false);

  const finishCreate = async (documentIds: string[]) => {
    setIsSaved(true);
    const result = await attachRun.run("attach", {
      items: documentIds.flatMap((documentId) =>
        store.projectIdsToAttach.map((projectId) => ({ documentId, projectId })),
      ),
      run: async ([assignment]) => {
        if (!assignment) return;
        const { documentId, projectId } = assignment;
        await client.guidelines.attachDocumentProject(organizationSlug, documentId, projectId);
      },
    });
    invalidateGuidelineLists();
    const succeeded = result.succeeded.length;
    const total = succeeded + result.failed.length + result.skipped.length;
    if (result.failed.length > 0) {
      toast.warning(
        intl.formatMessage(messages.assignPartial, {
          succeeded,
          total,
          reason: goSvcErrorMessage(result.firstError, intl.formatMessage(messages.assignFailed)),
        }),
      );
    } else if (result.skipped.length > 0) {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- People go on to another page.
      toast.info(intl.formatMessage(messages.assignStopped, { succeeded, total }));
    }
    rememberAddedGuidelines(queryClient, organizationSlug, documentIds);
    router.push(backHref);
  };

  return (
    <GuidelineUploadForm
      store={store}
      localeSuggestions={localeSuggestions}
      projects={projectsQuery.data ?? []}
      loadingProjects={projectsQuery.isPending}
      backLink={<OrgNavLink href={backHref} />}
      isSaved={isSaved}
      assigning={
        attachRun.progress && {
          ...attachRun.progress,
          onStop: attachRun.stop,
          isStopping: attachRun.isStopping,
        }
      }
      onUpload={async (file) => {
        const document = await upload({
          file,
          title: file.name,
          locales: store.locales,
          isGlobal: store.isGlobal,
        });
        void finishCreate([document.id]);
      }}
    >
      <WorkspaceGuidelineTextDialog
        open={store.textDialogOpen}
        onOpenChange={(open) => store.setTextDialogOpen(open)}
        organizationSlug={organizationSlug}
        initialLocales={store.locales}
        initialIsGlobal={store.isGlobal}
        onSaved={(guidelineId) => void finishCreate([guidelineId])}
      />
      <WorkspaceNotionPageDialog
        open={store.notionDialogOpen}
        onOpenChange={(open) => store.setNotionDialogOpen(open)}
        organizationSlug={organizationSlug}
        locales={store.locales}
        isGlobal={store.isGlobal}
        onLinked={(guidelineIds) => void finishCreate(guidelineIds)}
      />
    </GuidelineUploadForm>
  );
});
