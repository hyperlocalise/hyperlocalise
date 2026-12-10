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
import {
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowUUpLeftIcon,
  CaretDownIcon,
  LayoutIcon,
  SignpostIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { onboardingAnchorProps } from "@/components/onboarding/onboarding-flow";
import { cn } from "@/lib/primitives/cn";

import { isContentEditorDensity } from "./content-editor-density";
import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "./content-editor-layout-labels";
import { contentEditorLayoutMessages as messages } from "./content-editor-layout.messages";
import { useContentEditorRowPreferenceActions } from "./content-editor-row-preferences";
import { contentEditorRowSizeMessages as rowSizeMessages } from "./content-editor-row-size.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import {
  CONTENT_EDITOR_COMPACT_ROW_PRESETS,
  CONTENT_EDITOR_LAYOUT_PRESET_IDS,
  type ContentEditorLayoutPresetId,
} from "./views/content-editor-layout-presets";
import { CONTENT_EDITOR_VIEWS } from "./views/content-editor-view-registry";

/** The help page about arranging the editor (HL-1051). */
export const CONTENT_EDITOR_LAYOUT_HELP_URL =
  "https://hyperlocalise.dev/platform/translation/editor-layout";

/** The Layout button, which the layout tour points at. */
export const CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR = "content-editor-layout-button";

/**
 * The starting layouts this page offers, and picking one: the grid presets also switch
 * to Compact rows. Read inside an observer.
 */
export function useContentEditorLayoutPresets() {
  const store = useContentEditorWorkspace();
  const { setDensity } = useContentEditorRowPreferenceActions();
  // All languages needs every language's translations, which not every page loads.
  const hasAllLanguages = Boolean(store.viewInputs.inputs?.multilingual);
  const presets = CONTENT_EDITOR_LAYOUT_PRESET_IDS.filter(
    (preset) => preset !== "all-languages" || hasAllLanguages,
  );
  const applyPreset = (preset: ContentEditorLayoutPresetId) => {
    store.layout.applyPreset(preset);
    if (CONTENT_EDITOR_COMPACT_ROW_PRESETS.has(preset) && store.ui.density !== "compact") {
      setDensity("compact");
    }
  };
  return { presets, applyPreset };
}

/**
 * The editor header's Layout menu: starting layouts, every panel (hidden ones unchecked,
 * so none is ever lost), row size, lock, undo and reset.
 */
export const ContentEditorLayoutMenu = observer(function ContentEditorLayoutMenu({
  className,
}: {
  className?: string;
}) {
  const intl = useIntl();
  const store = useContentEditorWorkspace();
  const layout = store.layout;
  const { setDensity, setOneLine } = useContentEditorRowPreferenceActions();
  const { presets, applyPreset } = useContentEditorLayoutPresets();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={cn("h-7 gap-1.5 px-2", className)}
            {...onboardingAnchorProps(CONTENT_EDITOR_LAYOUT_BUTTON_ANCHOR)}
          />
        }
      >
        <LayoutIcon className="size-3.5" aria-hidden />
        <FormattedMessage {...messages.layoutButton} />
        <CaretDownIcon className="size-3 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-(--available-height) w-72 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.startingLayouts} />
          </DropdownMenuLabel>
          {presets.map((preset) => {
            const labels = CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset];
            return (
              <DropdownMenuItem key={preset} onClick={() => applyPreset(preset)}>
                <span className="flex min-w-0 flex-col">
                  <span>{intl.formatMessage(labels.name)}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {intl.formatMessage(labels.hint)}
                  </span>
                </span>
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...messages.panels} />
          </DropdownMenuLabel>
          {CONTENT_EDITOR_VIEWS.map((view) => {
            const shown = !layout.isHidden(view.id);
            const Icon = view.icon;
            return (
              <DropdownMenuCheckboxItem
                key={view.id}
                checked={shown}
                // The centre always keeps one surface.
                disabled={shown && !layout.canHide(view.id)}
                onCheckedChange={(checked) =>
                  checked ? layout.showView(view.id) : layout.hideView(view.id)
                }
              >
                <Icon aria-hidden />
                {intl.formatMessage(view.title)}
              </DropdownMenuCheckboxItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <FormattedMessage {...rowSizeMessages.rowSizeGroup} />
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={store.ui.density}
            onValueChange={(value) => {
              const next = String(value);
              if (isContentEditorDensity(next)) {
                setDensity(next);
              }
            }}
          >
            <DropdownMenuRadioItem value="comfortable">
              <FormattedMessage {...rowSizeMessages.comfortable} />
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="compact">
              <FormattedMessage {...rowSizeMessages.compact} />
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuCheckboxItem
            checked={store.ui.oneLine}
            onCheckedChange={(checked) => setOneLine(checked)}
          >
            <FormattedMessage {...rowSizeMessages.oneLine} />
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={layout.locked}
          onCheckedChange={(checked) => layout.setLocked(checked)}
        >
          <FormattedMessage {...messages.lockLayout} />
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem disabled={!layout.canUndo} onClick={() => layout.undo()}>
          <ArrowUUpLeftIcon aria-hidden />
          <FormattedMessage {...messages.undoLayoutChange} />
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => layout.resetLayout()}>
          <ArrowCounterClockwiseIcon aria-hidden />
          <FormattedMessage {...messages.resetLayout} />
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => store.guidance.replayFlow(CONTENT_EDITOR_TIPS.firstRun)}>
          <SquaresFourIcon aria-hidden />
          <FormattedMessage {...messages.changeStartingLayout} />
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => store.guidance.replayFlow(CONTENT_EDITOR_TIPS.tour)}>
          <SignpostIcon aria-hidden />
          <FormattedMessage {...messages.takeTour} />
        </DropdownMenuItem>
        <DropdownMenuItem
          render={<a href={CONTENT_EDITOR_LAYOUT_HELP_URL} target="_blank" rel="noreferrer" />}
        >
          <ArrowSquareOutIcon aria-hidden />
          <FormattedMessage {...messages.learnMore} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
