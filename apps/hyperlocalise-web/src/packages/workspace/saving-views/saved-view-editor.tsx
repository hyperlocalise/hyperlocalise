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
import { observer } from "mobx-react-lite";
import { useId, type FormEvent } from "react";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconPicker } from "@/packages/projects/choosing-project-icons/project-icon-picker";

import { savedViewEditorMessages as messages } from "./saved-view-editor.messages";
import { saveViewDraft, type SavedViews } from "./saved-views-store";

const DEFAULT_ICON: ProjectIcon = { type: "icon", name: "bookmark", color: "periwinkle" };

/** As many characters as go-svc takes (`settings-saved-views.go`). */
const NAME_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 200;

/**
 * The form for a new view, or for one that someone edits. Put it between the `ViewToolbar` and its
 * active filters: the filters there are what the view saves, and they stay in use while it is open.
 * While no view is being made it shows only that one could not be renamed, updated or deleted.
 */
export const SavedViewEditor = observer(function SavedViewEditor({
  savedViews,
}: {
  savedViews: SavedViews;
}) {
  const { draft } = savedViews;
  // A new form for each view, so that the name has the focus again.
  return draft ? (
    <SavedViewForm key={draft.viewId ?? "new"} savedViews={savedViews} draft={draft} />
  ) : savedViews.failure ? (
    <Box paddingY="1u">{savedViews.failure}</Box>
  ) : null;
});

const SavedViewForm = observer(function SavedViewForm({
  savedViews,
  draft: { viewId, details },
}: {
  savedViews: SavedViews;
  draft: NonNullable<SavedViews["draft"]>;
}) {
  const intl = useIntl();
  const hintId = useId();
  const { draftProblem: problem, saving } = savedViews;
  const nameTaken = problem === "name-taken";

  function submit(event: FormEvent) {
    event.preventDefault();
    void saveViewDraft(savedViews);
  }

  return (
    <form
      aria-label={
        viewId
          ? intl.formatMessage(messages.editView, {
              name: savedViews.items.find((view) => view.id === viewId)?.name ?? details.name,
            })
          : intl.formatMessage(messages.newView)
      }
      onSubmit={submit}
      onKeyDown={(event) => {
        // The icon picker is in a layer of its own and closes itself.
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        savedViews.cancelDraft();
      }}
      className="mt-3 mb-2 flex flex-col gap-2 rounded-xl border border-border bg-muted-faint p-3"
    >
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <ProjectIconPicker
          size="sm"
          label={intl.formatMessage(messages.icon)}
          value={details.icon ?? DEFAULT_ICON}
          isCustom={details.icon !== null}
          onChange={(icon) => savedViews.setDetails({ icon })}
          onReset={() => savedViews.setDetails({ icon: null })}
          disabled={saving}
        />
        <Input
          autoFocus
          width="lg"
          size="sm"
          value={details.name}
          maxLength={NAME_MAX_LENGTH}
          aria-label={intl.formatMessage(messages.name)}
          placeholder={intl.formatMessage(messages.name)}
          aria-invalid={nameTaken || undefined}
          aria-describedby={hintId}
          onChange={(event) => savedViews.setDetails({ name: event.target.value })}
        />
        <Input
          width="fill"
          size="sm"
          value={details.description}
          maxLength={DESCRIPTION_MAX_LENGTH}
          aria-label={intl.formatMessage(messages.description)}
          placeholder={intl.formatMessage(messages.description)}
          onChange={(event) => savedViews.setDetails({ description: event.target.value })}
        />
        <Row spacing="1u" alignY="center" width="auto" pushToEnd>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => savedViews.cancelDraft()}
          >
            {intl.formatMessage(messages.cancel)}
          </Button>
          <Button type="submit" size="sm" pending={saving} disabled={problem !== null}>
            {intl.formatMessage(viewId ? messages.save : messages.create)}
          </Button>
        </Row>
      </Row>
      <Text id={hintId} size="small" tone={nameTaken ? "critical" : "subtle"} aria-live="polite">
        {intl.formatMessage(
          nameTaken
            ? messages.nameTaken
            : problem === "nothing-to-save"
              ? messages.nothingToSave
              : savedViews.savesColumns
                ? messages.savesFiltersAndColumns
                : messages.savesFilters,
        )}
      </Text>
      {savedViews.failure}
    </form>
  );
});
