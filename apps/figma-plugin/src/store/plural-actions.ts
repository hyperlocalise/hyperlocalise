import { isValidPluralVariable, type PluralForms } from "../plural-forms";
import { requestFromSandbox } from "../sandbox-request";
import type { PluginStore } from "./plugin-store";

/** Reads the selected text layer and opens the plural editor for it. */
export function openPluralEditor(store: PluginStore) {
  return store.runAction("plural", async () => {
    const { selection, reason } = await requestFromSandbox(
      { type: "plural-read" },
      "plural-selection",
    );
    if (!selection) {
      throw new Error(reason ?? "Select one text layer on the canvas.");
    }
    store.pluralSelection.value = selection;
    store.pluralEditorOpen.value = true;
  });
}

export function closePluralEditor(store: PluginStore) {
  store.pluralEditorOpen.value = false;
  store.pluralSelection.value = null;
}

export function validatePluralForms(forms: PluralForms): string | null {
  if (!isValidPluralVariable(forms.variable)) {
    return "Use a number name made of letters, digits and _, such as count.";
  }
  if (!forms.other.trim()) {
    return "Enter the text for other amounts.";
  }
  return null;
}

export function savePluralForms(store: PluginStore, forms: PluralForms) {
  return store.runAction("plural", async () => {
    const selection = store.pluralSelection.value;
    if (!selection) {
      return;
    }
    const problem = validatePluralForms(forms);
    if (problem) {
      throw new Error(problem);
    }
    const saved = await requestFromSandbox(
      { type: "plural-set", nodeId: selection.nodeId, forms },
      "plural-saved",
    );
    store.pluralSelection.value = saved.selection;
    store.pluralEditorOpen.value = false;
    store.showToast(`“${saved.selection.layerName}” uploads with plural forms from now on.`);
  });
}

export function clearPluralForms(store: PluginStore) {
  return store.runAction("plural", async () => {
    const selection = store.pluralSelection.value;
    if (!selection) {
      return;
    }
    await requestFromSandbox({ type: "plural-clear", nodeId: selection.nodeId }, "plural-saved");
    closePluralEditor(store);
    store.showToast(`“${selection.layerName}” uploads its text again.`);
  });
}
