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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isSampleGuideline,
  SAMPLE_GUIDELINE_DOCUMENTS,
} from "@/lib/sample-workspace/sample-workspace-content";

import {
  SampleWorkspace,
  type SampleWorkspaceStepState,
  type SampleWorkspaceSteps,
} from "@/packages/workspace/editing-workspace/sample-workspace";
import { sampleWorkspaceSectionMessages as messages } from "@/packages/workspace/editing-workspace/sample-workspace.messages";

type SampleWorkspaceProject = { id: string; name: string };
type SampleWorkspaceStatus = { loaded: boolean; projects: SampleWorkspaceProject[] };

const IDLE_STEPS: SampleWorkspaceSteps = {
  projects: "pending",
  knowledge: "pending",
  guidelines: "pending",
};

function sampleWorkspaceApi() {
  return apiClient.api.orgs[":organizationSlug"]["sample-workspace"];
}

function sampleWorkspaceQueryKey(organizationSlug: string) {
  return ["sample-workspace", organizationSlug] as const;
}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") {
    return body.message;
  }
  return fallback;
}

/** Loads or removes the sample workspace in one go, showing each step as it runs. */
export function SampleWorkspaceSection({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [steps, setSteps] = useState<SampleWorkspaceSteps>(IDLE_STEPS);
  const [isRemoveOpen, setIsRemoveOpen] = useState(false);
  const api = sampleWorkspaceApi();
  const param = { organizationSlug };

  const statusQuery = useQuery({
    queryKey: sampleWorkspaceQueryKey(organizationSlug),
    queryFn: async () => {
      const response = await api.$get({ param });
      if (!response.ok) {
        throw new Error(intl.formatMessage(messages.statusFailed));
      }
      const body = (await response.json()) as { sampleWorkspace: SampleWorkspaceStatus };
      return body.sampleWorkspace;
    },
  });

  const setStep = (id: keyof SampleWorkspaceSteps, state: SampleWorkspaceStepState) =>
    setSteps((current) => ({ ...current, [id]: state }));

  const load = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      setSteps({ projects: "running", knowledge: "running", guidelines: "pending" });
      const response = await api.$post({ param });
      if (!response.ok) {
        setSteps(IDLE_STEPS);
        throw new Error(await readError(response, intl.formatMessage(messages.loadFailed)));
      }
      setSteps({ projects: "done", knowledge: "done", guidelines: "running" });

      // go-svc owns guideline ingest, so the documents are uploaded like a person would.
      // A plan without guidelines refuses the upload; the rest of the sample still works.
      try {
        for (const document of SAMPLE_GUIDELINE_DOCUMENTS) {
          const file = new File([document.content], document.filename, { type: "text/markdown" });
          await client.guidelines.uploadDocument(organizationSlug, {
            file,
            filename: document.filename,
            title: document.title,
            isGlobal: true,
          });
        }
        setStep("guidelines", "done");
      } catch {
        setStep("guidelines", "skipped");
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: sampleWorkspaceQueryKey(organizationSlug) });
      done.show(intl.formatMessage(doneMarkMessages.added));
    },
    onError: (error) => failure.show(intl.formatMessage(messages.loadFailed), error),
  });

  const remove = useMutation({
    mutationFn: async () => {
      // Before the projects: once they are gone the page offers no way to try again.
      try {
        const documents = await client.guidelines.listDocuments(organizationSlug);
        for (const document of documents.filter(isSampleGuideline)) {
          await client.guidelines.deleteDocument(organizationSlug, document.id);
        }
      } catch (error) {
        // Guidelines may be off for this plan; the sample projects are still removed.
        if (!(error instanceof GoSvcClientError && error.code === "feature_unavailable")) {
          throw new Error(intl.formatMessage(messages.removeFailed), { cause: error });
        }
      }
      const response = await api.$delete({ param });
      if (!response.ok) {
        throw new Error(await readError(response, intl.formatMessage(messages.removeFailed)));
      }
    },
    onSuccess: async () => {
      setIsRemoveOpen(false);
      setSteps(IDLE_STEPS);
      await queryClient.invalidateQueries({ queryKey: sampleWorkspaceQueryKey(organizationSlug) });
      done.show(intl.formatMessage(doneMarkMessages.removed));
    },
  });

  return (
    <SampleWorkspace
      projects={statusQuery.data?.loaded ? statusQuery.data.projects : null}
      isChecking={statusQuery.isLoading}
      checkFailed={statusQuery.isError}
      steps={load.isPending || load.isSuccess ? steps : null}
      isAdding={load.isPending}
      done={done.markAt()}
      failure={failure.notice}
      isRemoveOpen={isRemoveOpen}
      isRemoving={remove.isPending}
      removeError={remove.error}
      renderProjectLink={(projectId) => (
        <OrgNavLink href={`/org/${organizationSlug}/projects/${projectId}`} />
      )}
      onAdd={() => load.mutate()}
      onRemoveOpenChange={(open) => {
        setIsRemoveOpen(open);
        if (!open) remove.reset();
      }}
      onRemove={() => remove.mutate()}
    />
  );
}
