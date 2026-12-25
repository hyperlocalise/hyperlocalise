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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { exportGlossaryDialogMessages as messages } from "./export-glossary-dialog.messages";

export type GlossaryExportFormat = "csv" | "tbx" | "xlsx";
/** All concepts, or only the ones the list shows. */
export type GlossaryExportScope = "complete" | "filtered";

/** Picks the file type and which concepts go in it. */
export function ExportGlossaryDialog({
  open,
  onOpenChange,
  format,
  onFormatChange,
  scope,
  onScopeChange,
  canExportFiltered,
  filterCount,
  pending,
  onExport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  format: GlossaryExportFormat;
  onFormatChange: (format: GlossaryExportFormat) => void;
  scope: GlossaryExportScope;
  onScopeChange: (scope: GlossaryExportScope) => void;
  canExportFiltered: boolean;
  /** How many filters the list has on. */
  filterCount: number;
  pending: boolean;
  onExport: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.exportGlossaryTitle} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.exportGlossaryDescription} />
          </DialogDescription>
        </DialogHeader>
        <Box display="grid" spacing="2u">
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium text-foreground">
              <FormattedMessage {...messages.exportFormatLabel} />
            </legend>
            <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
              {(["tbx", "csv", "xlsx"] as const).map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant={format === option ? "default" : "outline"}
                  size="sm"
                  onClick={() => onFormatChange(option)}
                >
                  {option.toUpperCase()}
                </Button>
              ))}
            </Row>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium text-foreground">
              <FormattedMessage {...messages.exportScopeLabel} />
            </legend>
            <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
              <Button
                type="button"
                variant={scope === "complete" ? "default" : "outline"}
                size="sm"
                onClick={() => onScopeChange("complete")}
              >
                <FormattedMessage {...messages.exportScopeComplete} />
              </Button>
              <Button
                type="button"
                variant={scope === "filtered" ? "default" : "outline"}
                size="sm"
                disabled={!canExportFiltered}
                onClick={() => onScopeChange("filtered")}
              >
                <FormattedMessage {...messages.exportScopeFiltered} />
                {filterCount > 0 ? ` (${filterCount})` : ""}
              </Button>
            </Row>
            {canExportFiltered ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...messages.exportFilteredSummary} />
              </Text>
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.exportFilteredHint} />
              </Text>
            )}
          </fieldset>
        </Box>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            <FormattedMessage {...messages.cancelEdit} />
          </Button>
          <Button
            type="button"
            pending={pending}
            disabled={scope === "filtered" && !canExportFiltered}
            onClick={onExport}
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.exportStart} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
