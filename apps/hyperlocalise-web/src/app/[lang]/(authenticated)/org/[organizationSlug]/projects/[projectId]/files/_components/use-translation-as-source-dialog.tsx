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
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl, type MessageDescriptor } from "react-intl";
import { z } from "zod";

import { apiClient } from "@/lib/api-client-instance";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import {
  SendTranslationDialog,
  type DestinationFile,
  type TranslationDestination,
} from "@/packages/files/sending-translations/send-translation-dialog";
import { sendTranslationDialogMessages as messages } from "@/packages/files/sending-translations/send-translation-dialog.messages";

import {
  fetchTranslationAsSourceSends,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";

const notApprovedBodySchema = z.object({
  error: z.literal("translations_not_approved"),
  details: z.object({
    missingCount: z.number(),
    totalCount: z.number(),
    missingStrings: z.array(z.object({ key: z.string(), sourceText: z.string() })),
  }),
});

type NotApprovedDetails = z.infer<typeof notApprovedBodySchema>["details"];

/** The send was refused because some strings have no approved translation yet. */
class TranslationsNotApprovedError extends Error {
  readonly details: NotApprovedDetails;
  readonly locale: string;

  constructor(details: NotApprovedDetails, locale: string) {
    super("translations_not_approved");
    this.name = "TranslationsNotApprovedError";
    this.details = details;
    this.locale = locale;
  }
}

/** Refusals a person can reach from the dialog, by the route's error code. */
const REFUSAL_MESSAGES: Partial<Record<string, MessageDescriptor>> = {
  file_reads_differently: messages.readsDifferently,
  file_check_unavailable: messages.checkUnavailable,
  file_cannot_be_written: messages.cannotBeWritten,
  source_file_not_ready: messages.notReady,
  source_file_read_failed: messages.readFailed,
  no_strings: messages.noStrings,
  forbidden: messages.roleCannotSend,
  destination_file_replaced: messages.destinationChanged,
  destination_branch_protected: messages.destinationBranchProtected,
};

function translationSourceApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files["translation-source"];
}

export function UseTranslationAsSourceDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  /** Called once the other project has the file. */
  onSent?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const destinationsQuery = useQuery({
    queryKey: ["project-translation-source-destinations", organizationSlug, projectId],
    enabled: open,
    queryFn: async () => {
      const fallback = intl.formatMessage(messages.loadFailed);
      try {
        const response = await translationSourceApi().destinations.$get({
          param: { organizationSlug, projectId },
        });
        if (response.status !== 200) {
          throw await readApiResponseError(response, fallback);
        }
        const body = await response.json();
        return body.destinations;
      } catch (error) {
        if (error instanceof ApiResponseError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
  });

  // The same list the Files page marks its rows with; without it the dialog just says nothing.
  const sendsQuery = useQuery({
    queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
    enabled: open,
    queryFn: () => fetchTranslationAsSourceSends(organizationSlug, projectId),
  });

  const destinations = destinationsQuery.data ?? [];
  const destination =
    destinations.find((entry) => entry.id === selectedId) ?? destinations[0] ?? null;

  // What the chosen project has at that path, shown before sending; the server checks it again.
  const destinationFileQueryKey = [
    "project-translation-source-destination-file",
    organizationSlug,
    projectId,
    sourcePath,
    destination?.id ?? null,
  ];
  const destinationFileQuery = useQuery({
    queryKey: destinationFileQueryKey,
    enabled: open && destination !== null,
    staleTime: 0,
    queryFn: async (): Promise<DestinationFile | null> => {
      if (!destination) {
        return null;
      }
      const response = await translationSourceApi()["destination-file"].$get({
        param: { organizationSlug, projectId },
        query: { sourcePath, destinationProjectId: destination.id },
      });
      if (response.status !== 200) {
        throw await readApiResponseError(response, intl.formatMessage(messages.sendFailed));
      }
      return (await response.json()).destinationFile;
    },
  });
  const lastSend = destination
    ? sendsQuery.data?.get(sourcePath)?.find((send) => send.destinationProjectId === destination.id)
    : undefined;
  const loadErrorMessage =
    destinationsQuery.error instanceof Error
      ? destinationsQuery.error.message
      : intl.formatMessage(messages.loadFailed);

  const sendMutation = useMutation({
    mutationFn: async ({
      target,
      replaceVersionId,
    }: {
      target: TranslationDestination;
      replaceVersionId?: string;
    }) => {
      const fallback = intl.formatMessage(messages.sendFailed);
      try {
        const response = await translationSourceApi().$post({
          param: { organizationSlug, projectId },
          json: { sourcePath, destinationProjectId: target.id, replaceVersionId },
        });
        if (response.status === 201) {
          return target;
        }
        if (response.status === 409) {
          const refusal = notApprovedBodySchema.safeParse(
            await response
              .clone()
              .json()
              .catch(() => null),
          );
          if (refusal.success) {
            throw new TranslationsNotApprovedError(refusal.data.details, target.sourceLocale);
          }
        }
        const failure = await readApiResponseError(response, fallback);
        const refusal = failure.code ? REFUSAL_MESSAGES[failure.code] : undefined;
        throw refusal ? new ApiResponseError(intl.formatMessage(refusal), failure) : failure;
      } catch (error) {
        if (error instanceof ApiResponseError || error instanceof TranslationsNotApprovedError) {
          throw error;
        }
        throw new Error(fallback, { cause: error instanceof Error ? error : undefined });
      }
    },
    // The chosen project's file is read again after any send, so the notice stays true.
    onSettled: () => queryClient.invalidateQueries({ queryKey: destinationFileQueryKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
      });
      onOpenChange(false);
      onSent?.();
    },
  });

  const { error } = sendMutation;

  return (
    <SendTranslationDialog
      open={open}
      onOpenChange={onOpenChange}
      sourcePath={sourcePath}
      destinations={destinationsQuery.data ?? null}
      loadFailure={
        destinationsQuery.isError
          ? {
              reason: loadErrorMessage,
              retrying: destinationsQuery.isFetching,
              onRetry: () => void destinationsQuery.refetch(),
            }
          : null
      }
      destination={destination}
      onDestinationChange={({ id }) => {
        setSelectedId(id);
        sendMutation.reset();
      }}
      // Sent only on what the person sees now, so not while it is read again.
      destinationFile={
        destinationFileQuery.isFetching || destinationFileQuery.isPending
          ? { state: "checking", file: destinationFileQuery.data ?? null }
          : destinationFileQuery.isError
            ? { state: "failed", onRetry: () => void destinationFileQuery.refetch() }
            : { state: "ready", file: destinationFileQuery.data }
      }
      lastSend={lastSend}
      sending={sendMutation.isPending}
      failure={
        error instanceof TranslationsNotApprovedError
          ? { kind: "not_approved", locale: error.locale, ...error.details }
          : error
            ? { kind: "failed", reason: error.message }
            : null
      }
      onSend={(replaceVersionId) => {
        if (destination) sendMutation.mutate({ target: destination, replaceVersionId });
      }}
    />
  );
}
