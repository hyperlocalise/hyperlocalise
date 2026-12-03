import {
  IconButton,
  IconRefresh16,
  Muted,
  SegmentedControl,
  Text,
  VerticalSpace,
} from "@create-figma-plugin/ui";

import { FormField } from "../form-field";
import { FieldSkeleton } from "../loading-skeleton";
import { localeLabel } from "../locale-label";
import { PageMultiSelect } from "../page-multi-select";
import { allPageIds, FIGMA_LOCALE_STATUS_PAGE_LIMIT } from "../page-selection";
import type { ApplyTarget } from "../plugin-messages";
import { reloadLanguages } from "../store/connect-actions";
import { useStore } from "../store/store-context";
import { reloadPages, selectFitIssues } from "../store/translate-actions";
import { TextButton } from "../text-button";
import { TooltipWrap } from "../tooltip-wrap";
import type { StepProgress } from "../workflow-ui";
import { LayoutTools } from "./layout-tools";

export function ProgressLine({ progress, label }: { progress: StepProgress; label?: string }) {
  return (
    <div className="stepProgress" aria-label={label}>
      <Text>
        <Muted>{progress.label}</Muted>
      </Text>
      <progress className="progressBar" max={100} value={progress.value} />
    </div>
  );
}

function PagesField() {
  const store = useStore();
  const busy = store.busy.value != null;
  const loading = store.pagesLoading.value;
  const pages = store.pages.value;
  const selected = store.selectedPageIds.value;

  return (
    <FormField label="Pages">
      <div className="pageFieldRow">
        <div className="pageFieldSelect">
          {loading ? (
            <FieldSkeleton />
          ) : (
            <PageMultiSelect
              pages={pages}
              selectedPageIds={selected}
              maxSelected={FIGMA_LOCALE_STATUS_PAGE_LIMIT}
              disabled={busy}
              placeholder="Select pages"
              onChange={(pageIds) => store.updatePageSelection(pageIds)}
            />
          )}
        </div>
        <TooltipWrap label="Reload pages">
          <IconButton
            aria-label="Reload pages"
            disabled={loading || busy}
            onClick={() => reloadPages(store)}
          >
            <IconRefresh16 />
          </IconButton>
        </TooltipWrap>
      </div>
      <div className="pageMenuActions">
        <TextButton
          disabled={busy || loading || store.allPagesSelected.value}
          onClick={() =>
            store.updatePageSelection(allPageIds(pages).slice(0, FIGMA_LOCALE_STATUS_PAGE_LIMIT))
          }
        >
          Select all
        </TextButton>
        <TextButton
          disabled={busy || loading || selected.length === 0}
          onClick={() => store.updatePageSelection([])}
        >
          Clear
        </TextButton>
      </div>
      {pages.length > FIGMA_LOCALE_STATUS_PAGE_LIMIT ? (
        <div className="fieldDescription">
          <Text>
            <Muted>Select up to {FIGMA_LOCALE_STATUS_PAGE_LIMIT} pages at a time.</Muted>
          </Text>
        </div>
      ) : null}
    </FormField>
  );
}

/** Where each language stands for the selected pages; also picks what Apply writes. */
function LanguageStatusList() {
  const store = useStore();
  const busy = store.busy.value != null;
  const loading = store.localesLoading.value || store.applyStatusLoading.value;
  const rows = store.languageRows.value;
  const multi = store.settings.value.applyTarget === "copies";

  return (
    <FormField label="Languages">
      <div className="languageListHeader">
        <Text>
          <Muted>{multi ? "Choose the languages to apply." : "Choose the language to show."}</Muted>
        </Text>
        <TooltipWrap label="Reload status">
          <IconButton
            aria-label="Reload status"
            disabled={busy || store.localesLoading.value}
            onClick={() => void reloadLanguages(store)}
          >
            <IconRefresh16 />
          </IconButton>
        </TooltipWrap>
      </div>
      {loading && rows.every((row) => row.summary.label === "Not started") ? (
        <FieldSkeleton />
      ) : (
        <ul className="languageList" role="listbox" aria-multiselectable={multi}>
          {rows.map((row) => (
            <li key={row.locale}>
              <button
                type="button"
                role="option"
                aria-selected={row.chosen}
                className={`languageRow${row.chosen ? " languageRowChosen" : ""}`}
                disabled={busy}
                onClick={() => store.chooseLocale(row.locale)}
              >
                <span
                  className={`languageCheck${multi && !row.isSource ? " languageCheckBox" : ""}`}
                >
                  {row.chosen ? "✓" : ""}
                </span>
                <span className="languageName">
                  {row.isSource ? `${row.label} (original)` : row.label}
                </span>
                {row.onCanvas && !multi ? <span className="languageBadge">On canvas</span> : null}
                <span className={`languageStatus languageStatus-${row.summary.tone}`}>
                  {row.summary.label}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </FormField>
  );
}

const APPLY_TARGET_OPTIONS = [
  { value: "copies", children: "Page copies" },
  { value: "originals", children: "Original pages" },
];

function ApplyTargetField() {
  const store = useStore();
  const target = store.settings.value.applyTarget;
  return (
    <FormField label="Put translations on">
      <SegmentedControl
        value={target}
        disabled={store.busy.value != null}
        options={APPLY_TARGET_OPTIONS}
        onValueChange={(value: string) =>
          store.updateSettings({ applyTarget: value as ApplyTarget })
        }
      />
      <div className="fieldDescription">
        <Text>
          <Muted>
            {target === "copies"
              ? "Each language gets its own page, such as “Home — German”, rebuilt from the original on every Apply. The original stays as is."
              : "Replaces the text on the original pages. Choose the original language to switch back."}
          </Muted>
        </Text>
      </div>
    </FormField>
  );
}

function FitIssues() {
  const store = useStore();
  const issues = store.fitIssues.value;
  if (issues.length === 0) {
    return null;
  }
  return (
    <div className="fitIssues" role="status">
      {issues.map((issue) => (
        <div key={issue.locale} className="inlineActions">
          <Text>
            <Muted>
              {issue.nodeIds.length} {issue.nodeIds.length === 1 ? "layer is" : "layers are"} too
              long in {localeLabel(issue.locale)}.
            </Muted>
          </Text>
          <TextButton
            disabled={store.busy.value != null}
            onClick={() => void selectFitIssues(store, issue.nodeIds)}
          >
            Select layers
          </TextButton>
        </div>
      ))}
    </div>
  );
}

export function TranslateTab() {
  const store = useStore();
  const polling = store.pageJobPollingProgress.value;
  const applyProgress = store.busy.value === "apply" ? store.applyProgress.value : null;
  const { appUrl, organizationSlug, projectId } = store.settings.value;
  return (
    <>
      <PagesField />
      <VerticalSpace space="medium" />
      <LanguageStatusList />
      {organizationSlug && projectId ? (
        <div className="fieldDescription">
          <TextButton
            onClick={() =>
              store.openExternal(`${appUrl}/org/${organizationSlug}/projects/${projectId}`)
            }
          >
            Review translations in Hyperlocalise
          </TextButton>
        </div>
      ) : null}
      <VerticalSpace space="medium" />
      <ApplyTargetField />
      {polling ? <ProgressLine progress={polling} label="Translation progress" /> : null}
      {applyProgress ? <ProgressLine progress={applyProgress} /> : null}
      <FitIssues />
      <VerticalSpace space="medium" />
      <LayoutTools />
    </>
  );
}
