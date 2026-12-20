import { Button, Columns, Muted, Text, Textbox, VerticalSpace } from "@create-figma-plugin/ui";
import { useEffect, useMemo } from "preact/hooks";

import { FormField } from "../form-field";
import { FIDELITY_LABELS } from "../frame-preview";
import { localeLabel } from "../locale-label";
import { TextButton } from "../text-button";
import { DesignContextController, type DesignContextProps } from "./design-context-controller";
import { KeyLinker } from "./key-linker";

export type DesignContextPanelProps = DesignContextProps;

function FitIssues({
  controller,
  disabled,
}: {
  controller: DesignContextController;
  disabled: boolean;
}) {
  if (controller.issues.value.length === 0) {
    return null;
  }
  const overflow = controller.overflowCount.value;
  const overLimit = controller.overLimitCount.value;
  return (
    <div className="fieldDescription inlineActions">
      <Text>
        <Muted>
          {overflow > 0 ? `${overflow} overflow. ` : ""}
          {overLimit > 0 ? `${overLimit} over the character limit.` : ""}
        </Muted>
      </Text>
      <TextButton disabled={disabled} onClick={() => void controller.selectIssues()}>
        Select layers
      </TextButton>
    </div>
  );
}

function PreviewReports({ controller }: { controller: DesignContextController }) {
  const reports = controller.previewReports.value;
  if (reports.length === 0) {
    return null;
  }
  return (
    <ul className="previewReports">
      {reports.map((report) => (
        <li key={report.fileName}>
          <Text>
            <Muted>
              {report.frameName}: {FIDELITY_LABELS[report.fidelity]}, {report.linkedLayers} linked
              {report.linkedLayers === 1 ? " layer" : " layers"}.
              {report.issues ? ` ${report.issues}.` : ""}
            </Muted>
          </Text>
        </li>
      ))}
    </ul>
  );
}

/** For strings that already exist as keys: link layers, sync frames, preview fit. */
export function DesignContextPanel(props: DesignContextPanelProps) {
  const controller = useMemo(() => new DesignContextController(props), []);
  controller.props = props;
  const { project, pageId, locale, disabled } = props;

  useEffect(() => {
    let cancelled = false;
    void controller.loadPage(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pageId]);

  useEffect(() => {
    controller.resetForPage();
  }, [pageId, project.id]);

  const progress = controller.progress.value;

  return (
    <div className="designContext">
      <VerticalSpace space="medium" />
      <Text>
        <Muted>
          Use this when the text already exists as strings in {project.name}, for example from your
          code. Link layers to those strings, then send screenshots so translators see where each
          one appears.
        </Muted>
      </Text>
      <VerticalSpace space="small" />
      <Columns space="extraSmall">
        <Button fullWidth secondary disabled={disabled} onClick={() => void controller.match()}>
          Link to strings
        </Button>
        <Button fullWidth secondary disabled={disabled} onClick={() => void controller.sync()}>
          Send screenshots
        </Button>
      </Columns>
      <VerticalSpace space="extraSmall" />
      <Button
        fullWidth
        secondary
        disabled={disabled}
        onClick={() => void controller.exportPreviews()}
      >
        Export HTML previews
      </Button>
      <div className="fieldDescription">
        <Text>
          <Muted>
            Saves each frame as a preview that reviewers can edit in place. Upload the files in
            Screenshots.
          </Muted>
        </Text>
      </div>
      <PreviewReports controller={controller} />
      {controller.showFileLink.value ? (
        <>
          <VerticalSpace space="small" />
          <FormField label="Figma file link" hint="Share → Copy link. Saved with this file.">
            <Textbox
              spellCheck={false}
              value={controller.fileLinkDraft.value}
              onValueInput={(value: string) => (controller.fileLinkDraft.value = value)}
              disabled={disabled}
              placeholder="https://www.figma.com/design/…"
            />
          </FormField>
        </>
      ) : null}
      <VerticalSpace space="small" />
      <Columns space="extraSmall">
        <Button
          fullWidth
          secondary
          disabled={disabled || !locale}
          onClick={() => void controller.preview()}
        >
          {locale ? `Preview ${localeLabel(locale)}` : "Preview"}
        </Button>
        <Button
          fullWidth
          secondary
          disabled={disabled || !controller.previewing.value}
          onClick={() => void controller.restore()}
        >
          Restore source
        </Button>
      </Columns>
      <div className="fieldDescription">
        <Text>
          <Muted>
            Preview shows translations on linked layers so you can check they fit. Restore undoes
            it.
          </Muted>
        </Text>
      </div>
      {progress ? (
        <div className="stepProgress">
          <Text>
            <Muted>{progress.label}</Muted>
          </Text>
          <progress className="progressBar" max={100} value={progress.value} />
        </div>
      ) : null}
      <FitIssues controller={controller} disabled={disabled} />
      <VerticalSpace space="medium" />
      <KeyLinker controller={controller} disabled={disabled} />
    </div>
  );
}
