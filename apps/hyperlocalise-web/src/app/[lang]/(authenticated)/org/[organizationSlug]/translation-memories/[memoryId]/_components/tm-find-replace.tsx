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
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";
import type { MemoryEntryRecord } from "@/api/routes/memory/memory.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

export function TmFindReplace({
  organizationSlug,
  memoryId,
  entries,
  onSaved,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  entries: MemoryEntryRecord[];
  onSaved: () => Promise<void>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const [scope, setScope] = useState("target");
  const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    whole ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped,
    matchCase ? "gu" : "giu",
  );
  const changes = find
    ? entries.flatMap((entry) => {
        const sourceText =
          scope === "target"
            ? entry.sourceText
            : entry.sourceText.replace(pattern, () => replacement);
        const targetText =
          scope === "source"
            ? entry.targetText
            : entry.targetText.replace(pattern, () => replacement);
        return sourceText === entry.sourceText && targetText === entry.targetText
          ? []
          : [{ entry, sourceText, targetText }];
      })
    : [];
  const replace = useMutation({
    mutationFn: async () => {
      const results = await mapWithConcurrency(
        changes,
        4,
        async ({ entry, sourceText, targetText }) => {
          try {
            await client.memory.entries.update(organizationSlug, memoryId, entry.id, {
              expectedVersion: entry.version,
              sourceText,
              targetText,
              reviewStatus: "pending",
            });
            return true;
          } catch {
            return false;
          }
        },
      );
      return results.filter((result) => !result).length;
    },
    onSuccess: async (failed) => {
      await onSaved();
      if (failed)
        toast.error(
          intl.formatMessage(
            {
              defaultMessage:
                "{failed, number} units could not be updated. Check the latest translations before trying again.",
              id: "bCl84Yqvtx",
              description: "Partial replacement failure",
            },
            { failed },
          ),
        );
      else
        toast.success(
          intl.formatMessage({
            defaultMessage: "Changes saved as drafts.",
            id: "pBtbMyh7XL",
            description: "Replacements complete",
          }),
        );
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !replace.isPending) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl [&_[data-slot=dialog-title]]:text-xl sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage
              defaultMessage="Find and replace"
              id="O8qybSQ0vl"
              description="Replace text in units"
            />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              defaultMessage="Search the units on this page. Changed units go back to draft for review."
              id="iefUpUxOsD"
              description="Replacement scope"
            />
          </DialogDescription>
        </DialogHeader>
        <fieldset disabled={replace.isPending} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm">
            <FormattedMessage defaultMessage="Find" id="FpmPqst+k2" description="Text to find" />
            <Input maxLength={500} value={find} onChange={(event) => setFind(event.target.value)} />
          </label>
          <label className="grid gap-2 text-sm">
            <FormattedMessage
              defaultMessage="Replace with"
              id="03+pH0xkQ8"
              description="Replacement text"
            />
            <Input
              maxLength={500}
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
            <select
              className="rounded-lg border bg-background p-2"
              aria-label={intl.formatMessage({
                defaultMessage: "Search in",
                id: "rYC8yj3oTo",
                description: "Replacement scope selector",
              })}
              value={scope}
              onChange={(event) => setScope(event.target.value)}
            >
              <option value="source">
                {intl.formatMessage({
                  defaultMessage: "Source",
                  id: "EzH2ftohzu",
                  description: "Replace source text",
                })}
              </option>
              <option value="target">
                {intl.formatMessage({
                  defaultMessage: "Target",
                  id: "o5SIqDa9kX",
                  description: "Replace target text",
                })}
              </option>
              <option value="both">
                {intl.formatMessage({
                  defaultMessage: "Both",
                  id: "PxFuUmgBKt",
                  description: "Replace both texts",
                })}
              </option>
            </select>
            <label>
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(event) => setMatchCase(event.target.checked)}
              />{" "}
              <FormattedMessage
                defaultMessage="Match case"
                id="RRN7/hmwzR"
                description="Case sensitive replacement"
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={whole}
                onChange={(event) => setWhole(event.target.checked)}
              />{" "}
              <FormattedMessage
                defaultMessage="Whole word"
                id="c01mHw/xDg"
                description="Whole word replacement"
              />
            </label>
          </div>
        </fieldset>
        <ul className="max-h-64 divide-y overflow-auto text-sm">
          {changes.map(({ entry, sourceText, targetText }) => (
            <li key={entry.id} className="grid gap-1 py-3 wrap-anywhere">
              {sourceText !== entry.sourceText && (
                <p>
                  {entry.sourceLocale} ·{" "}
                  <del className="text-muted-foreground">{entry.sourceText}</del> → {sourceText}
                </p>
              )}
              {targetText !== entry.targetText && (
                <p>
                  {entry.targetLocale} ·{" "}
                  <del className="text-muted-foreground">{entry.targetText}</del> → {targetText}
                </p>
              )}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" disabled={replace.isPending} onClick={onClose}>
            <FormattedMessage
              defaultMessage="Cancel"
              id="eoVKrdLg2f"
              description="Close replace dialog"
            />
          </Button>
          <Button
            disabled={
              !changes.length ||
              replace.isPending ||
              changes.some((item) => !item.sourceText.trim() || !item.targetText.trim())
            }
            onClick={() => replace.mutate()}
          >
            <FormattedMessage
              defaultMessage="Replace in {count, plural, one {# unit} other {# units}}"
              id="ANlOBxA4se"
              values={{ count: changes.length }}
              description="Apply replacement"
            />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
