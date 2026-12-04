import {
  Checkbox,
  Disclosure,
  Muted,
  SegmentedControl,
  Text,
  Textbox,
  VerticalSpace,
} from "@create-figma-plugin/ui";
import { useEffect, useState } from "preact/hooks";

import { FormField } from "../form-field";
import { buildPatternKeyName } from "../key-naming";
import { useStore } from "../store/store-context";
import { changeUploadOptions } from "../store/translate-actions";
import {
  DEFAULT_KEY_PATTERN,
  normalizeMaxLengthPercent,
  parseLabels,
  type KeyCase,
  type KeyNaming,
  type UploadOptions,
} from "../upload-options";
import type { UploadSegmentStats } from "../upload-segments";

const KEY_NAMING_OPTIONS = [
  { value: "id", children: "Random id" },
  { value: "pattern", children: "From names" },
];

const KEY_CASE_OPTIONS = [
  { value: "snake", children: "snake_case" },
  { value: "camel", children: "camelCase" },
];

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** One line on what the options left out or merged, so the counts above add up. */
export function uploadStatsLine(stats: UploadSegmentStats | undefined, icuCount = 0) {
  if (!stats) {
    return null;
  }
  const skipped = [
    stats.skippedHidden > 0 ? `${stats.skippedHidden} hidden` : null,
    stats.skippedLocked > 0 ? `${stats.skippedLocked} locked` : null,
    stats.skippedUntranslatable > 0
      ? `${stats.skippedUntranslatable} with nothing to translate`
      : null,
  ].filter(Boolean);
  const parts = [
    skipped.length > 0 ? `Skipped ${skipped.join(", ")}.` : null,
    stats.merged > 0 ? `${plural(stats.merged, "duplicate")} merged.` : null,
    stats.rekeyed > 0 ? `${plural(stats.rekeyed, "copied layer")} got a key of its own.` : null,
    icuCount > 0 ? `${plural(icuCount, "text")} with placeholders or plural forms.` : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

/** A text field that saves when it loses focus, since each save rebuilds the preview. */
function CommitTextbox({
  value,
  onCommit,
  placeholder,
  disabled,
  ariaLabel,
}: {
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  disabled: boolean;
  ariaLabel: string;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <Textbox
      aria-label={ariaLabel}
      spellCheck={false}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      onValueInput={(next: string) => setDraft(next)}
      onBlur={() => {
        if (draft !== value) {
          onCommit(draft);
        }
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === "Enter") {
          (event.currentTarget as HTMLInputElement).blur();
        }
      }}
    />
  );
}

function KeyNamingFields({
  options,
  disabled,
  change,
}: {
  options: UploadOptions;
  disabled: boolean;
  change: (patch: Partial<UploadOptions>) => void;
}) {
  const example = buildPatternKeyName(
    options.keyPattern,
    { page: "Checkout", frame: "Payment Form", element: "Pay Button" },
    options.keyCase,
  );
  return (
    <FormField label="Keys for new layers">
      <SegmentedControl
        value={options.keyNaming}
        disabled={disabled}
        options={KEY_NAMING_OPTIONS}
        onValueChange={(value: string) => change({ keyNaming: value as KeyNaming })}
      />
      {options.keyNaming === "pattern" ? (
        <>
          <VerticalSpace space="extraSmall" />
          <CommitTextbox
            ariaLabel="Key pattern"
            value={options.keyPattern}
            placeholder={DEFAULT_KEY_PATTERN}
            disabled={disabled}
            onCommit={(value) => change({ keyPattern: value.trim() || DEFAULT_KEY_PATTERN })}
          />
          <VerticalSpace space="extraSmall" />
          <SegmentedControl
            value={options.keyCase}
            disabled={disabled}
            options={KEY_CASE_OPTIONS}
            onValueChange={(value: string) => change({ keyCase: value as KeyCase })}
          />
        </>
      ) : null}
      <div className="fieldDescription">
        <Text>
          <Muted>
            {options.keyNaming === "pattern"
              ? `Use [%page], [%frame] and [%element]. Example: figma.k.${example || "…"}. Layers uploaded before keep their keys.`
              : "Each layer gets a random id. Layers uploaded before keep their keys."}
          </Muted>
        </Text>
      </div>
    </FormField>
  );
}

export function UploadOptionsPanel() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const options = store.settings.value.uploadOptions;
  const disabled = store.busy.value != null || store.uploadPreviewLoading.value;
  const change = (patch: Partial<UploadOptions>) => void changeUploadOptions(store, patch);

  return (
    <Disclosure open={open} title="Upload options" onClick={() => setOpen(!open)}>
      <div className="optionList">
        <Checkbox
          value={options.skipHidden}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ skipHidden: value })}
        >
          <Text>Skip hidden layers</Text>
        </Checkbox>
        <Checkbox
          value={options.skipLocked}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ skipLocked: value })}
        >
          <Text>Skip locked layers</Text>
        </Checkbox>
        <Checkbox
          value={options.skipUntranslatable}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ skipUntranslatable: value })}
        >
          <Text>Skip numbers, symbols and layers named “#…”</Text>
        </Checkbox>
        <Checkbox
          value={options.mergeDuplicates}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ mergeDuplicates: value })}
        >
          <Text>Upload identical texts once</Text>
        </Checkbox>
        {options.mergeDuplicates ? (
          <div className="fieldDescription optionNote">
            <Text>
              <Muted>
                On pages uploaded before, the other copies’ strings are removed with their
                translations. Apply still fills those layers from the one string.
              </Muted>
            </Text>
          </div>
        ) : null}
        <Checkbox
          value={options.layerContext}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ layerContext: value })}
        >
          <Text>Add page, frame and layer as context</Text>
        </Checkbox>
        <Checkbox
          value={options.keepApprovedTranslations}
          disabled={disabled}
          onValueChange={(value: boolean) => change({ keepApprovedTranslations: value })}
        >
          <Text>Keep approved translations when text changes</Text>
        </Checkbox>
      </div>
      <VerticalSpace space="small" />
      <FormField
        label="Character limit"
        hint="Percent of the original length, such as 130. Leave empty for no limit."
      >
        <CommitTextbox
          ariaLabel="Character limit percent"
          value={options.maxLengthPercent == null ? "" : String(options.maxLengthPercent)}
          placeholder="No limit"
          disabled={disabled}
          onCommit={(value) => change({ maxLengthPercent: normalizeMaxLengthPercent(value) })}
        />
      </FormField>
      <VerticalSpace space="small" />
      <FormField label="Labels" hint="Added to every string, such as checkout, release-12.">
        <CommitTextbox
          ariaLabel="Labels"
          value={options.labels.join(", ")}
          placeholder="No labels"
          disabled={disabled}
          onCommit={(value) => change({ labels: parseLabels(value) })}
        />
      </FormField>
      <VerticalSpace space="small" />
      <KeyNamingFields options={options} disabled={disabled} change={change} />
    </Disclosure>
  );
}
