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
import { LinkIcon, PlusIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";
import type { HyperlabVariant } from "@/packages/hyperlab/running-experiments/experiment";
import { createFlagDialogMessages } from "@/packages/hyperlab/editing-flags/create-flag-dialog.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { ExperimentChanges } from "../experiment-changes";
import { attachFlagSheetMessages as messages } from "./attach-flag-sheet.messages";
import { variantCardMessages } from "./variant-card.messages";

export function AttachFlagSheet({
  open,
  onOpenChange,
  changes,
  variant,
  flags,
  assignedFlagIds,
  onReload,
  onAttached,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  changes: ExperimentChanges;
  variant: HyperlabVariant;
  flags: HyperlabFlag[];
  assignedFlagIds: Set<string>;
  onReload: () => Promise<unknown>;
  /** Runs once the card has the flag. */
  onAttached: (flagId: string) => void;
}) {
  const failure = useHyperlabFailure();
  const { clear: clearFailure } = failure;
  const available = flags.filter(
    (flag) => flag.kind === "experiment" && !assignedFlagIds.has(flag.id),
  );
  const firstAvailableId = available[0]?.id ?? "";
  const [tab, setTab] = useState("existing");
  const [flagId, setFlagId] = useState(firstAvailableId);
  const [newKey, setNewKey] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }
    clearFailure();
    setFlagId(firstAvailableId);
    setNewKey("");
    setTab(firstAvailableId ? "existing" : "new");
  }, [open, firstAvailableId, clearFailure]);

  const attach = useAction({
    onStart: failure.clear,
    /** Null creates the flag first. */
    run: async (existingId: string | null) => {
      const id = existingId ?? (await changes.createFlag(newKey)).id;
      await changes.addFlag({ flagId: id, variantId: variant.id, enabled: true });
      return id;
    },
    onDone: async (attachedFlagId) => {
      onOpenChange(false);
      await onReload();
      onAttached(attachedFlagId);
    },
    onFail: (_input, error) => failure.show(variantCardMessages.attachFlagFailed, error),
  });

  const flagItems = available.map((flag) => ({ value: flag.id, label: flag.key }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg">
        <SheetHeader>
          <SheetTitle>
            <FormattedMessage {...messages.attachFlagTitle} values={{ variant: variant.key }} />
          </SheetTitle>
          <SheetDescription>
            <FormattedMessage {...messages.attachFlagDescription} />
          </SheetDescription>
        </SheetHeader>
        <SheetBody>
          <Rows spacing="2u">
            <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
              <TabsList width="fill">
                <TabsTrigger value="existing">
                  <FormattedMessage {...messages.existingFlagTab} />
                </TabsTrigger>
                <TabsTrigger value="new">
                  <FormattedMessage {...messages.newFlagTab} />
                </TabsTrigger>
              </TabsList>
              <TabsContent value="existing">
                {available.length === 0 ? (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.noFlagsToAttach} />
                  </TypographyP>
                ) : (
                  <Field>
                    <FieldLabel>
                      <FormattedMessage {...experimentWordsMessages.pickFlagLabel} />
                    </FieldLabel>
                    <Select
                      value={flagId}
                      items={flagItems}
                      onValueChange={(next) => {
                        if (next) {
                          setFlagId(next);
                        }
                      }}
                    >
                      <SelectTrigger width="full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {flagItems.map((item) => (
                            <SelectItem key={item.value} value={item.value} label={item.label}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </TabsContent>
              <TabsContent value="new">
                <Field>
                  <FieldLabel htmlFor="hyperlab-attach-new-flag">
                    <FormattedMessage {...experimentWordsMessages.flagKeyLabel} />
                  </FieldLabel>
                  <Input
                    id="hyperlab-attach-new-flag"
                    value={newKey}
                    onChange={(event) => setNewKey(event.target.value)}
                    placeholder="japan-checkout-cta"
                  />
                  <FieldDescription>
                    <FormattedMessage {...messages.flagKeyHint} />
                  </FieldDescription>
                </Field>
              </TabsContent>
            </Tabs>
            {failure.notice}
          </Rows>
        </SheetBody>
        <SheetFooter>
          {tab === "existing" ? (
            <Button
              type="button"
              pending={attach.isPending}
              disabled={!flagId}
              onClick={() => attach.start(flagId)}
            >
              <LinkIcon data-icon="inline-start" />
              <FormattedMessage {...variantCardMessages.attachFlag} />
            </Button>
          ) : (
            <Button
              type="button"
              pending={attach.isPending}
              disabled={!newKey.trim()}
              onClick={() => attach.start(null)}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...createFlagDialogMessages.createFlag} />
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
