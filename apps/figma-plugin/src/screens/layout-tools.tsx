import {
  Button,
  Checkbox,
  Columns,
  Disclosure,
  Muted,
  Text,
  Textbox,
  VerticalSpace,
} from "@create-figma-plugin/ui";
import { useEffect, useState } from "preact/hooks";

import { FormField } from "../form-field";
import { formatIcuMessage, parseSampleValues, serializeSampleValues } from "../icu-format";
import { buildPluralMessage, type PluralForms } from "../plural-forms";
import {
  clearPluralForms,
  closePluralEditor,
  openPluralEditor,
  savePluralForms,
  validatePluralForms,
} from "../store/plural-actions";
import { useStore } from "../store/store-context";
import { pseudoLocalizePages } from "../store/translate-actions";
import { TextButton } from "../text-button";

function SampleValuesField({ disabled }: { disabled: boolean }) {
  const store = useStore();
  const saved = serializeSampleValues(store.settings.value.sampleValues);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  return (
    <FormField
      label="Sample values"
      hint="Shown for placeholders and plurals on page copies and pseudo pages, such as count=3, name=Alex."
    >
      <Textbox
        aria-label="Sample values"
        spellCheck={false}
        value={draft}
        placeholder="count=1"
        disabled={disabled}
        onValueInput={(value: string) => setDraft(value)}
        onBlur={() => store.updateSettings({ sampleValues: parseSampleValues(draft) })}
      />
    </FormField>
  );
}

function PseudoFields({ disabled }: { disabled: boolean }) {
  const store = useStore();
  const options = store.settings.value.pseudoOptions;
  const update = (patch: Partial<typeof options>) =>
    store.updateSettings({ pseudoOptions: { ...options, ...patch } });
  return (
    <FormField label="Pseudo-localization">
      <Text>
        <Muted>
          Writes accented, longer text to a “Pseudo” copy of each selected page, then lists layers
          that no longer fit. Nothing is sent to Hyperlocalise.
        </Muted>
      </Text>
      <VerticalSpace space="extraSmall" />
      <div className="optionList">
        <Checkbox
          value={options.accents}
          disabled={disabled}
          onValueChange={(value: boolean) => update({ accents: value })}
        >
          <Text>Accented letters</Text>
        </Checkbox>
        <Checkbox
          value={options.brackets}
          disabled={disabled}
          onValueChange={(value: boolean) => update({ brackets: value })}
        >
          <Text>Brackets at both ends</Text>
        </Checkbox>
      </div>
      <VerticalSpace space="extraSmall" />
      <Columns space="extraSmall">
        <Textbox
          aria-label="Extra length percent"
          value={String(options.expansionPercent)}
          disabled={disabled}
          onValueInput={(value: string) => {
            const parsed = Number.parseInt(value, 10);
            if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 300) {
              update({ expansionPercent: parsed });
            }
          }}
        />
        <Button
          fullWidth
          secondary
          disabled={disabled || store.selectedPageIds.value.length === 0}
          loading={store.busy.value === "apply" && Boolean(store.applyProgress.value)}
          onClick={() => void pseudoLocalizePages(store)}
        >
          Pseudo-localize
        </Button>
      </Columns>
      <div className="fieldDescription">
        <Text>
          <Muted>Extra length in percent. 30 to 40 covers most languages.</Muted>
        </Text>
      </div>
    </FormField>
  );
}

function PluralEditor() {
  const store = useStore();
  const selection = store.pluralSelection.value;
  const busy = store.busy.value != null;
  const initial: PluralForms = selection?.forms ?? {
    variable: "count",
    one: selection?.text ?? "",
    other: selection?.text ?? "",
  };
  const [forms, setForms] = useState<PluralForms>(initial);
  useEffect(() => setForms(initial), [selection?.nodeId]);
  if (!selection) {
    return null;
  }
  const problem = validatePluralForms(forms);
  const sample = problem
    ? null
    : formatIcuMessage(
        buildPluralMessage(forms),
        store.sourceLocale.value,
        store.settings.value.sampleValues,
      );
  const set = (patch: Partial<PluralForms>) => setForms({ ...forms, ...patch });

  return (
    <div className="pluralEditor" role="group" aria-label="Plural forms">
      <Text>
        <Muted>
          Plural forms for “{selection.layerName}”. Use # where the number goes. Translators fill
          every form their language needs.
        </Muted>
      </Text>
      <VerticalSpace space="extraSmall" />
      <FormField label="Number name">
        <Textbox
          aria-label="Number name"
          spellCheck={false}
          value={forms.variable}
          disabled={busy}
          onValueInput={(value: string) => set({ variable: value })}
        />
      </FormField>
      <VerticalSpace space="extraSmall" />
      <FormField label="Zero (optional)">
        <Textbox
          aria-label="Zero form"
          value={forms.zero ?? ""}
          placeholder="No items"
          disabled={busy}
          onValueInput={(value: string) => set({ zero: value })}
        />
      </FormField>
      <VerticalSpace space="extraSmall" />
      <FormField label="One">
        <Textbox
          aria-label="One form"
          value={forms.one}
          placeholder="# item"
          disabled={busy}
          onValueInput={(value: string) => set({ one: value })}
        />
      </FormField>
      <VerticalSpace space="extraSmall" />
      <FormField label="Other amounts">
        <Textbox
          aria-label="Other form"
          value={forms.other}
          placeholder="# items"
          disabled={busy}
          onValueInput={(value: string) => set({ other: value })}
        />
      </FormField>
      <div className="fieldDescription">
        <Text>
          <Muted>{problem ?? `With the sample values: ${sample}`}</Muted>
        </Text>
      </div>
      <VerticalSpace space="small" />
      <Columns space="extraSmall">
        <Button
          fullWidth
          disabled={busy || problem != null}
          onClick={() => void savePluralForms(store, forms)}
        >
          Save
        </Button>
        <Button fullWidth secondary disabled={busy} onClick={() => closePluralEditor(store)}>
          Cancel
        </Button>
      </Columns>
      {selection.forms ? (
        <div className="fieldDescription">
          <TextButton danger disabled={busy} onClick={() => void clearPluralForms(store)}>
            Remove plural forms
          </TextButton>
        </div>
      ) : null}
    </div>
  );
}

/** Pseudo-localization, sample values and plural forms: checks before translations exist. */
export function LayoutTools() {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const busy = store.busy.value != null;
  return (
    <Disclosure open={open} title="Layout tools" onClick={() => setOpen(!open)}>
      <PseudoFields disabled={busy} />
      <VerticalSpace space="medium" />
      <SampleValuesField disabled={busy} />
      <VerticalSpace space="medium" />
      <FormField label="Plural forms">
        {store.pluralEditorOpen.value ? (
          <PluralEditor />
        ) : (
          <>
            <Text>
              <Muted>
                Give a selected text layer one and other forms, such as “# item” and “# items”. It
                uploads as one plural string.
              </Muted>
            </Text>
            <div className="fieldDescription">
              <TextButton disabled={busy} onClick={() => void openPluralEditor(store)}>
                Set plural forms for the selected layer…
              </TextButton>
            </div>
          </>
        )}
      </FormField>
    </Disclosure>
  );
}
