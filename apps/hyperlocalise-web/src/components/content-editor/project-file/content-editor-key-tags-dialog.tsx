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
import { useEffect, useState } from "react";
import { FloppyDiskIcon, MinusIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import type { ContentEditorBulkProgressListener } from "@/components/content-editor/shared/dependencies";
import { Badge } from "@/components/ui/badge";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { isValidLabelId } from "@/lib/projects/content-editor/label-id";
import { parseTagInput } from "@/packages/content-editor/describing-keys/key-details";

import { contentEditorKeyTagsDialogMessages as messages } from "./content-editor-key-tags-dialog.messages";

/** The most tags one change adds or removes, as internal/keymeta allows. */
const maxTagsPerChange = 20;

/** Adds and removes tags on the ticked strings. */
export function ContentEditorKeyTagsDialog({
  open,
  onOpenChange,
  stringCount,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stringCount: number;
  onSave: (
    input: { addTags: string[]; removeTags: string[] },
    onProgress: ContentEditorBulkProgressListener,
  ) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { clear: clearFailure } = failure;
  const [add, setAdd] = useState("");
  const [remove, setRemove] = useState("");
  /** Tags are checked on save, not while people are still typing one. */
  const [isChecked, setIsChecked] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  /** Set while the strings take more than one request. */
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);

  useEffect(() => {
    if (open) {
      setAdd("");
      setRemove("");
      setIsChecked(false);
      clearFailure();
    }
  }, [open, clearFailure]);

  const addTags = parseTagInput(add);
  const removeTags = parseTagInput(remove);

  function problemOf(tags: string[]) {
    if (!tags.every(isValidLabelId)) return intl.formatMessage(messages.invalidTag);
    if (tags.length > maxTagsPerChange) {
      return intl.formatMessage(messages.tooManyTags, { limit: maxTagsPerChange });
    }
    return undefined;
  }

  const addProblem = problemOf(addTags);
  const removeProblem = problemOf(removeTags);

  async function save() {
    failure.clear();
    if (addProblem || removeProblem) {
      setIsChecked(true);
      return;
    }
    setIsSaving(true);
    try {
      await onSave({ addTags, removeTags }, (completed, total) =>
        setProgress({ completed, total }),
      );
      onOpenChange(false);
    } catch (saveError) {
      failure.show(intl.formatMessage(messages.saveFailed), saveError);
    } finally {
      setIsSaving(false);
      setProgress(null);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !isSaving) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} values={{ count: stringCount }} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      failure={failure.notice}
      progress={
        progress ? (
          <OperationProgress label={<FormattedMessage {...messages.saving} />} {...progress} />
        ) : null
      }
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitDisabled={addTags.length + removeTags.length === 0}
      pending={isSaving}
      onSubmit={() => void save()}
    >
      <OptionRow
        label={<FormattedMessage {...messages.addLabel} />}
        error={isChecked ? addProblem : undefined}
      >
        <OptionInput
          label={intl.formatMessage(messages.addLabel)}
          icon={<PlusIcon aria-hidden className="text-success" />}
          width="full"
          value={add}
          autoFocus
          placeholder="release-7, checkout"
          disabled={isSaving}
          invalid={isChecked && addProblem !== undefined}
          onValueChange={(value) => {
            setAdd(value);
            setIsChecked(false);
          }}
        />
        <TypedTags tags={addTags} isChecked={isChecked} />
      </OptionRow>
      <OptionRow
        label={<FormattedMessage {...messages.removeLabel} />}
        error={isChecked ? removeProblem : undefined}
      >
        <OptionInput
          label={intl.formatMessage(messages.removeLabel)}
          icon={<MinusIcon aria-hidden className="text-destructive" />}
          width="full"
          value={remove}
          disabled={isSaving}
          invalid={isChecked && removeProblem !== undefined}
          onValueChange={(value) => {
            setRemove(value);
            setIsChecked(false);
          }}
        />
        <TypedTags tags={removeTags} isChecked={isChecked} />
      </OptionRow>
    </FormDialog>
  );
}

/** Shows where one tag ends and the next starts, as commas and spaces both split them, and which one is wrong. */
function TypedTags({ tags, isChecked }: { tags: string[]; isChecked: boolean }) {
  if (tags.length === 0) return null;
  return (
    <Box dir="ltr" display="flex" flexWrap="wrap" gap="0.5u" paddingY="0.5u" paddingStart="1u">
      {tags.map((tag) => (
        <Badge key={tag} variant={isChecked && !isValidLabelId(tag) ? "destructive" : "outline"}>
          {tag}
        </Badge>
      ))}
    </Box>
  );
}
