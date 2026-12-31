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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { announce } from "@ui-sdk/core";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import type { SavedViewRecord, SavedViewUpdateBody } from "@/lib/go-svc/go-svc-saved-view-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { NewSavedView, SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";
import { useSavedViews } from "@/packages/workspace/saving-views/use-saved-views";

import { SavedViewDeleted } from "./saved-view-deleted";
import { savedViewsMessages as messages } from "./saved-views.messages";

/** Why a view was not saved, when go-svc says so. */
function saveErrorReason(error: unknown) {
  if (error instanceof GoSvcClientError) {
    if (error.code === "saved_view_name_taken") return messages.nameTaken;
    if (error.code === "saved_view_limit_reached") return messages.limitReached;
  }
  return null;
}

// `failure` says that something failed.
const saved = () => true;
const notSaved = () => false;

/**
 * The signed-in person's saved views of one list, kept on the server. Someone in a vendor team
 * reaches only their own tasks, so for them there are no views and no way to add one.
 */
export function useWorkspaceSavedViews<TState>({
  organizationSlug,
  projectId,
  list,
  format,
  state,
  onOpen,
  tableId,
  enabled = true,
}: {
  organizationSlug: string;
  /** Set when the list's filters only make sense in one project, such as its labels. */
  projectId?: string;
  /** Lowercase words joined by hyphens, such as `queries`. */
  list: string;
  format: SavedViewFormat<TState>;
  state: TState;
  onOpen: (state: TState) => void;
  /** The id that the list gives to `useTableLayout`, for views that keep its columns too. */
  tableId?: string;
  enabled?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const showNotSaved = (error: unknown) => {
    const title = intl.formatMessage(messages.saveFailed);
    const reason = saveErrorReason(error);
    failure.show(title, reason ? intl.formatMessage(reason) : goSvcErrorMessage(error, title));
  };
  const done = useDoneMark();
  const [deleted, setDeleted] = useState<SavedViewRecord | null>(null);
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const isVendor = useOptionalAppShellSession()?.isVendor ?? false;
  const queryKey = ["saved-views", organizationSlug, list, projectId ?? null];
  const query = useQuery({
    queryKey,
    queryFn: () => client.savedView.list(organizationSlug, { list, projectId }),
    enabled: enabled && !isVendor,
  });

  const change = (update: (views: SavedViewRecord[]) => SavedViewRecord[]) =>
    queryClient.setQueryData<SavedViewRecord[]>(queryKey, (views) => views && update(views));
  /** Changes the views before the server answers, and returns them as they were. */
  const changeEarly = (update: (views: SavedViewRecord[]) => SavedViewRecord[]) => {
    const before = queryClient.getQueryData<SavedViewRecord[]>(queryKey);
    change(update);
    return before;
  };
  // A failed change can mean that another tab changed the views, so read them again.
  const readAgain = () => void queryClient.invalidateQueries({ queryKey });
  const undoChange = (before: SavedViewRecord[] | undefined) => {
    if (before) queryClient.setQueryData(queryKey, before);
    readAgain();
  };

  const create = useMutation({
    onMutate: () => {
      failure.clear();
      setDeleted(null);
    },
    mutationFn: (body: NewSavedView) =>
      client.savedView.create(organizationSlug, { list, projectId, ...body }),
    onSuccess: (view) => change((views) => [...views, view]),
    onError: (error) => {
      showNotSaved(error);
      readAgain();
    },
  });

  const update = useMutation({
    mutationFn: ({ viewId, body }: { viewId: string; body: SavedViewUpdateBody }) =>
      client.savedView.update(organizationSlug, viewId, body),
    // Shown right away, so the old name doesn't flash after a rename.
    onMutate: ({ viewId, body }) => {
      failure.clear();
      setDeleted(null);
      return changeEarly((views) =>
        views.map((view) => (view.id === viewId ? { ...view, ...body } : view)),
      );
    },
    onSuccess: (view, { body }) => {
      change((views) => views.map((item) => (item.id === view.id ? view : item)));
      if (body.state) done.show(intl.formatMessage(doneMarkMessages.updated));
    },
    onError: (error, _, before) => {
      showNotSaved(error);
      undoChange(before);
    },
  });

  const remove = useMutation({
    mutationFn: (view: SavedViewRecord) => client.savedView.delete(organizationSlug, view.id),
    onMutate: ({ id }) => {
      failure.clear();
      setDeleted(null);
      return changeEarly((views) => views.filter((view) => view.id !== id));
    },
    onSuccess: (_, view) => {
      setDeleted(view);
      announce(intl.formatMessage(messages.deleted, { name: view.name }));
    },
    onError: (error, _view, before) => {
      const title = intl.formatMessage(messages.deleteFailed);
      failure.show(title, goSvcErrorMessage(error, title));
      undoChange(before);
    },
  });

  const views = query.data ?? [];
  const { mutate: createView } = create;
  // One element until it changes, because the store passes it on to the toolbar.
  const result = useMemo(
    () =>
      deleted ? (
        <SavedViewDeleted
          name={deleted.name}
          onUndo={() => {
            const { name, description, icon, state: deletedState } = deleted;
            createView(
              { name, description, icon, state: deletedState },
              { onError: () => setDeleted(deleted) },
            );
          }}
        />
      ) : (
        done.markAt()
      ),
    [createView, deleted, done],
  );
  return useSavedViews({
    source: {
      views,
      loading: !query.isSuccess,
      retry: query.isError ? () => void query.refetch() : undefined,
      create: (view) => create.mutateAsync(view).then(saved, notSaved),
      update: (viewId, body) => update.mutateAsync({ viewId, body }).then(saved, notSaved),
      remove: (viewId) => {
        const view = views.find((item) => item.id === viewId);
        if (view) remove.mutate(view);
      },
      failure,
      result,
    },
    format,
    state,
    tableId,
    onOpen: (next) => {
      setDeleted(null);
      onOpen(next);
    },
  });
}
