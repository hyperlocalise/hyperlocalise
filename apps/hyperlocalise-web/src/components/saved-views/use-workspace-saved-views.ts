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
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import type { SavedViewRecord, SavedViewUpdateBody } from "@/lib/go-svc/go-svc-saved-view-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { NewSavedView, SavedViewFormat } from "@/packages/saving-views/saved-view";
import { useSavedViews } from "@/packages/saving-views/use-saved-views";

import { savedViewsMessages as messages } from "./saved-views.messages";

function saveErrorMessage(error: unknown) {
  if (error instanceof GoSvcClientError) {
    if (error.code === "saved_view_name_taken") return messages.nameTaken;
    if (error.code === "saved_view_limit_reached") return messages.limitReached;
  }
  return messages.saveFailed;
}

// The mutations say themselves that something failed.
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
  enabled?: boolean;
}) {
  const intl = useIntl();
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
    mutationFn: (body: NewSavedView) =>
      client.savedView.create(organizationSlug, { list, projectId, ...body }),
    onSuccess: (view) => change((views) => [...views, view]),
    onError: (error) => {
      toast.error(intl.formatMessage(saveErrorMessage(error)));
      readAgain();
    },
  });

  const update = useMutation({
    mutationFn: ({ viewId, body }: { viewId: string; body: SavedViewUpdateBody }) =>
      client.savedView.update(organizationSlug, viewId, body),
    // Shown right away, so the old name doesn't flash after a rename.
    onMutate: ({ viewId, body }) =>
      changeEarly((views) =>
        views.map((view) => (view.id === viewId ? { ...view, ...body } : view)),
      ),
    onSuccess: (view, { body }) => {
      change((views) => views.map((item) => (item.id === view.id ? view : item)));
      if (body.state) toast.success(intl.formatMessage(messages.updated, { name: view.name }));
    },
    onError: (error, _, before) => {
      toast.error(intl.formatMessage(saveErrorMessage(error)));
      undoChange(before);
    },
  });

  const remove = useMutation({
    mutationFn: (view: SavedViewRecord) => client.savedView.delete(organizationSlug, view.id),
    onMutate: ({ id }) => changeEarly((views) => views.filter((view) => view.id !== id)),
    onSuccess: (_, { name, description, icon, state: deleted }) => {
      toast(intl.formatMessage(messages.deleted, { name }), {
        action: {
          label: intl.formatMessage(messages.undo),
          onClick: () => create.mutate({ name, description, icon, state: deleted }),
        },
      });
    },
    onError: (_error, _view, before) => {
      toast.error(intl.formatMessage(messages.deleteFailed));
      undoChange(before);
    },
  });

  const views = query.data ?? [];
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
    },
    format,
    state,
    onOpen,
  });
}
