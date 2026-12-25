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
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useState } from "react";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  isSampleGuideline,
  SAMPLE_GUIDELINE_DOCUMENTS,
} from "@/lib/sample-workspace/sample-workspace-content";
import { Spinner } from "@/components/ui/spinner";
import { List, ListItem } from "@/components/ui/list";

import { SampleWorkspaceRow } from "./sample-workspace-row";
import { sampleWorkspaceSectionMessages as messages } from "./sample-workspace-section.messages";

type SampleWorkspaceProject = { id: string; name: string };
type SampleWorkspaceStatus = { loaded: boolean; projects: SampleWorkspaceProject[] };

type StepId = "projects" | "knowledge" | "guidelines";
type StepState = "pending" | "running" | "done" | "skipped";

const STEPS: { id: StepId; label: MessageDescriptor }[] = [
  { id: "projects", label: messages.stepProjects },
  { id: "knowledge", label: messages.stepKnowledge },
  { id: "guidelines", label: messages.stepGuidelines },
];

const IDLE_STEPS: Record<StepId, StepState> = {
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

function StepIcon({ state }: { state: StepState }) {
  switch (state) {
    case "running":
      return <Spinner tone="subtle" aria-hidden />;
    case "done":
      return <CheckCircleIcon weight="fill" className="size-4 text-primary" />;
    case "pending":
    case "skipped":
      return <CircleIcon className="size-4 text-subtle-foreground" />;
  }
}

/** Loads or removes the sample workspace in one go, showing each step as it runs. */
export function SampleWorkspaceSection({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const done = useDoneMark();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [steps, setSteps] = useState<Record<StepId, StepState>>(IDLE_STEPS);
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

  const setStep = (id: StepId, state: StepState) =>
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

  const status = statusQuery.data;
  const isLoaded = status?.loaded ?? false;
  const showSteps = load.isPending || load.isSuccess;

  return (
    <SampleWorkspaceRow
      done={done.markAt()}
      action={
        isLoaded ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={remove.isPending || load.isPending}
            onClick={() => setIsRemoveOpen(true)}
          >
            <FormattedMessage {...messages.removeButton} />
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            pending={load.isPending}
            pendingLabel={<FormattedMessage {...messages.loadingButton} />}
            disabled={statusQuery.isLoading || statusQuery.isError}
            onClick={() => load.mutate()}
          >
            <FormattedMessage {...messages.loadButton} />
          </Button>
        )
      }
    >
      <Rows spacing="3u">
        {failure.notice}
        {showSteps ? (
          <List spacing="1u" size="small">
            {STEPS.map((step) => (
              <ListItem key={step.id}>
                <Row spacing="1u" alignY="center">
                  <StepIcon state={steps[step.id]} />
                  <Text
                    tagName="span"
                    size="inherit"
                    tone={steps[step.id] === "pending" ? "subtlest" : "content"}
                  >
                    <FormattedMessage {...step.label} />
                  </Text>
                  {steps[step.id] === "skipped" ? (
                    <Badge variant="outline">
                      <FormattedMessage {...messages.stepSkipped} />
                    </Badge>
                  ) : null}
                </Row>
              </ListItem>
            ))}
          </List>
        ) : null}

        {isLoaded && status ? (
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            {status.projects.map((project) => (
              <Button
                key={project.id}
                render={<OrgNavLink href={`/org/${organizationSlug}/projects/${project.id}`} />}
                variant="outline"
                size="sm"
              >
                <FormattedMessage
                  {...messages.openProject}
                  values={{ projectName: project.name }}
                />
              </Button>
            ))}
          </Row>
        ) : null}

        {statusQuery.isError ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.statusFailed} />
          </Text>
        ) : null}
      </Rows>

      <DeleteDialog
        open={isRemoveOpen}
        onOpenChange={(open) => {
          setIsRemoveOpen(open);
          if (!open) remove.reset();
        }}
        title={<FormattedMessage {...messages.removeDialogTitle} />}
        description={<FormattedMessage {...messages.removeDialogDescription} />}
        confirmLabel={<FormattedMessage {...messages.removeDialogConfirm} />}
        pending={remove.isPending}
        failure={
          remove.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.removeFailed)}
              reason={remove.error.message}
            />
          ) : null
        }
        onConfirm={() => remove.mutate()}
      />
    </SampleWorkspaceRow>
  );
}
