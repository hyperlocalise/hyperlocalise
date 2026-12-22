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
import { useRef } from "react";
import { CopyIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { TypographyH4, TypographyP } from "@/components/ui/typography";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { HyperlabFlagQueryBridge } from "../store/hyperlab-query-bridge";
import {
  HyperlabWorkspaceProvider,
  useHyperlabWorkspace,
} from "../store/hyperlab-workspace-context";
import { hyperlabMessages } from "./hyperlab.messages";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabFlag,
  type HyperlabFlagConfig,
  type HyperlabUsage,
} from "./hyperlab-api";
import { HyperlabFlagAssignments } from "./hyperlab-flag-assignments";
import { HyperlabJsonEditor, useCopyText } from "./hyperlab-json-editor";
import { FLAG_KIND_BADGES } from "./hyperlab-library";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import { HyperlabLoadError, HyperlabLoadingRows } from "./hyperlab-ui";
import { libraryPaths, usageOf } from "./hyperlab-usage";
import { DeleteSharedItem, SaveErrorAlert } from "./hyperlab-usage-ui";

type FlagDetailData = { flag: HyperlabFlag; config: HyperlabFlagConfig; usage?: HyperlabUsage };

type FlagDetailProps = {
  organizationSlug: string;
  flagId: string;
  /** Set inside a project's Releases, for the way back. The flag itself is the workspace's. */
  projectId?: string;
  canWrite: boolean;
};

export function HyperlabFlagDetail(props: FlagDetailProps) {
  return (
    <HyperlabWorkspaceProvider>
      <HyperlabFlagDetailConnected {...props} />
    </HyperlabWorkspaceProvider>
  );
}

const HyperlabFlagDetailConnected = observer(function HyperlabFlagDetailConnected({
  organizationSlug,
  flagId,
  projectId,
  canWrite,
}: FlagDetailProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const copy = useCopyText();
  const { flag: store } = useHyperlabWorkspace();
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const assignments = useRef<HTMLDivElement>(null);
  const paths = libraryPaths(organizationSlug, "flags", projectId);
  const queryKey = hyperlabQueryKeys.flag(organizationSlug, flagId);
  const param = { organizationSlug, flagId };

  const detailQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const response = await client.flags[":flagId"].$get({ param });
      return readHyperlabJson<FlagDetailData>(
        response,
        intl.formatMessage(hyperlabMessages.loadError),
      );
    },
  });
  const flag = detailQuery.data?.flag;
  const usage = usageOf(detailQuery.data);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const saveError = intl.formatMessage(messages.saveFailed);
      const { description, configText, config } = store;
      // Separate requests: whichever succeeds is no longer unsaved, so a retry sends only the rest.
      const results = await Promise.allSettled([
        store.descriptionDirty
          ? client.flags[":flagId"]
              .$put({ param, json: { description } })
              .then((response) => readHyperlabJson(response, saveError))
              .then(() => store.markDescriptionSaved(description))
          : undefined,
        store.configDirty && config.ok
          ? client.flags[":flagId"].config
              .$put({ param, json: { value: config.value } })
              .then((response) => readHyperlabJson(response, saveError))
              .then(() => store.markConfigSaved(configText))
          : undefined,
      ]);
      const failed = results.find((result) => result.status === "rejected");
      if (failed) {
        throw failed.reason;
      }
    },
    onSuccess: () => {
      toast.success(intl.formatMessage(messages.flagSaved));
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.flags(organizationSlug) }),
      ]),
  });

  const isInvalid = flag?.kind === "config" && store.configDirty && !store.config.ok;

  return (
    <>
      <HyperlabFlagQueryBridge flag={flag} config={detailQuery.data?.config} />
      {leaveGuardDialog}
      <HyperlabPageShell
        testId="page-hyperlab-flag-detail"
        title={flag?.key ?? intl.formatMessage(hyperlabMessages.flagsTitle)}
        backHref={paths.list}
        actions={
          <>
            <Badge variant="outline">
              <FormattedMessage {...messages.workspaceBadge} />
            </Badge>
            {canWrite && flag ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!store.isDirty || saveMutation.isPending}
                  onClick={() => {
                    store.discard();
                    saveMutation.reset();
                  }}
                >
                  <FormattedMessage {...messages.cancel} />
                </Button>
                <Button
                  type="button"
                  disabled={!store.isDirty || isInvalid || saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                >
                  {saveMutation.isPending ? <Spinner data-icon="inline-start" /> : null}
                  <FormattedMessage
                    {...(saveMutation.isPending ? messages.saving : messages.saveChanges)}
                  />
                </Button>
              </>
            ) : null}
          </>
        }
      >
        {detailQuery.isError ? (
          <HyperlabLoadError error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
        ) : null}
        {detailQuery.isPending ? <HyperlabLoadingRows /> : null}
        {flag ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                <FormattedMessage {...FLAG_KIND_BADGES[flag.kind]} />
              </Badge>
              <code className="font-mono text-xs break-all">{flag.key}</code>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={intl.formatMessage(messages.copyKey)}
                onClick={() => void copy(flag.key)}
              >
                <CopyIcon />
              </Button>
              {store.isDirty ? (
                <Badge variant="secondary">
                  <FormattedMessage {...messages.unsaved} />
                </Badge>
              ) : null}
            </div>
            {saveMutation.error ? <SaveErrorAlert error={saveMutation.error} /> : null}
            <Field className="max-w-2xl">
              <FieldLabel htmlFor="hyperlab-flag-description">
                <FormattedMessage {...messages.description} />
              </FieldLabel>
              <Input
                id="hyperlab-flag-description"
                value={store.description}
                onChange={(event) => store.setDescription(event.target.value)}
                disabled={!canWrite}
              />
            </Field>
            {flag.kind === "config" ? (
              <section className="flex flex-col gap-3">
                <TypographyH4 id="hyperlab-flag-config-label" className="pb-0">
                  <FormattedMessage {...messages.jsonTitle} />
                </TypographyH4>
                <Alert intent="warning" announce="static">
                  <AlertDescription>
                    <FormattedMessage {...messages.configNotice} />
                  </AlertDescription>
                </Alert>
                <HyperlabJsonEditor
                  id="hyperlab-flag-config"
                  labelledBy="hyperlab-flag-config-label"
                  value={store.configText}
                  result={store.config}
                  disabled={!canWrite}
                  onChange={(text) => store.setConfigText(text)}
                  onFormat={() => store.formatConfig()}
                />
                {store.configDirty ? (
                  <TypographyP size="xsmall" tone="subtle" className="break-all">
                    <FormattedMessage
                      {...messages.currentValue}
                      values={{
                        value: (
                          <code className="font-mono">
                            {JSON.stringify(detailQuery.data?.config.value ?? null)}
                          </code>
                        ),
                      }}
                    />
                  </TypographyP>
                ) : null}
              </section>
            ) : (
              <div ref={assignments} tabIndex={-1} className="scroll-mt-4 outline-none">
                <HyperlabFlagAssignments
                  organizationSlug={organizationSlug}
                  flag={flag}
                  usage={usage}
                  canWrite={canWrite}
                />
              </div>
            )}
            {canWrite ? (
              <DeleteSharedItem
                organizationSlug={organizationSlug}
                kind={flag.kind === "config" ? "config" : "flag"}
                name={flag.key}
                usage={usage}
                onUsage={(next) =>
                  queryClient.setQueryData<FlagDetailData>(queryKey, (current) =>
                    current ? { ...current, usage: next } : current,
                  )
                }
                onReview={() => {
                  assignments.current?.scrollIntoView({ block: "start" });
                  assignments.current?.focus({ preventScroll: true });
                }}
                request={async () => {
                  const response = await client.flags[":flagId"].$delete({ param });
                  if (!response.ok) {
                    await readHyperlabJson(response, intl.formatMessage(messages.deleteFailed));
                  }
                }}
                onDeleted={() => {
                  void queryClient.invalidateQueries({
                    queryKey: hyperlabQueryKeys.flags(organizationSlug),
                  });
                  leaveTo(paths.list);
                }}
              />
            ) : null}
          </div>
        ) : null}
      </HyperlabPageShell>
    </>
  );
});
