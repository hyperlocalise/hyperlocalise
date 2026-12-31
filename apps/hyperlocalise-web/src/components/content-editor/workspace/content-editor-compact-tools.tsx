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
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { ContentEditorViewBadge } from "@/packages/content-editor/arranging-panels/panel-badge";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
  type ContentEditorViewId,
} from "@/packages/content-editor/arranging-panels/panels";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { ContentEditorViewOutlet } from "./views/content-editor-view-outlet";
import { selectViewBadge } from "./views/content-editor-workspace-view-model";
import { useViewAvailabilityContext } from "./views/use-content-editor-view-availability";

/** The panels that the tabs of the narrow workspace leave out. */
const COMPACT_TOOLS: readonly ContentEditorViewId[] = [
  "how-translated",
  "queries",
  "glossary",
  "guideline",
  "style-guide",
  "reference-files",
];

/** Opens the panels that a wide workspace has on its right, where there is no room for them. */
export const ContentEditorCompactTools = observer(function ContentEditorCompactTools() {
  const store = useContentEditorWorkspace();
  const context = useViewAvailabilityContext();
  const views = CONTENT_EDITOR_VIEWS.filter(
    (view) => COMPACT_TOOLS.includes(view.id) && view.availableFor(context),
  );

  return (
    <Row spacing="0.5u" alignY="center" width="auto">
      {views.map(({ id, title, icon: Icon }) => {
        const badge = selectViewBadge(store, id);
        return (
          <Tooltip key={id}>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="compact"
                  onClick={() => store.showTool(id)}
                />
              }
            >
              <Icon aria-hidden />{" "}
              <VisuallyHidden>
                <FormattedMessage {...title} />
              </VisuallyHidden>
              {badge ? <ContentEditorViewBadge badge={badge} /> : null}
            </TooltipTrigger>
            <TooltipContent>
              <FormattedMessage {...title} />
            </TooltipContent>
          </Tooltip>
        );
      })}
    </Row>
  );
});

/** The panel that is open over the narrow workspace. */
export const ContentEditorCompactToolSheet = observer(function ContentEditorCompactToolSheet() {
  const { viewInputs } = useContentEditorWorkspace();
  const tool = viewInputs.compactTool;

  return (
    <Sheet
      open={tool !== null}
      onOpenChange={(open) => {
        if (!open) viewInputs.setCompactTool(null);
      }}
    >
      {tool ? (
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              <FormattedMessage {...getContentEditorView(tool).title} />
            </SheetTitle>
          </SheetHeader>
          <Box flexSize="grow" minHeight="0">
            <ContentEditorViewOutlet id={tool} />
          </Box>
        </SheetContent>
      ) : null}
    </Sheet>
  );
});
