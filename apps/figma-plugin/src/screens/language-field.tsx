import { Dropdown, IconButton, IconRefresh16, Muted, Text } from "@create-figma-plugin/ui";

import { FormField } from "../form-field";
import { FieldSkeleton } from "../loading-skeleton";
import { localeLabel } from "../locale-label";
import { reloadLanguages } from "../store/connect-actions";
import { useStore } from "../store/store-context";
import { TooltipWrap } from "../tooltip-wrap";

/** Language for previews of strings linked from code; the original language is not offered. */
export function LanguageField() {
  const store = useStore();
  const busy = store.busy.value != null;
  const loading = store.localesLoading.value;
  const project = store.selectedProject.value;
  const sourceLocale = store.sourceLocale.value;
  const options = store.translateToOptions.value.filter((locale) => locale.value !== sourceLocale);
  const selected = store.settings.value.selectedLocale;
  const value = options.some((locale) => locale.value === selected) ? selected : null;

  return (
    <>
      <FormField label="Preview language">
        <div className="pageFieldRow">
          <div className="pageFieldSelect">
            {loading ? (
              <FieldSkeleton />
            ) : (
              <Dropdown
                value={value}
                options={options.map((locale) => ({ value: locale.value, text: locale.label }))}
                placeholder={project ? "Select a language" : "Select a project first"}
                disabled={busy || !project}
                onValueChange={(next: string) => store.updateSettings({ selectedLocale: next })}
              />
            )}
          </div>
          <TooltipWrap label="Reload languages">
            <IconButton
              aria-label="Reload languages"
              disabled={loading || !project || busy}
              onClick={() => void reloadLanguages(store)}
            >
              <IconRefresh16 />
            </IconButton>
          </TooltipWrap>
        </div>
      </FormField>
      {project ? (
        <div className="fieldDescription">
          <Text>
            <Muted>Original language: {localeLabel(project.sourceLocale)}</Muted>
          </Text>
        </div>
      ) : null}
    </>
  );
}
