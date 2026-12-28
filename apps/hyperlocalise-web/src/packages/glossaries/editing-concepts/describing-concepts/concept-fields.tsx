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
import { FormattedMessage } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import type { ConceptDraft } from "../glossary-concept-store";
import { ConceptPictureField, type UploadConceptPicture } from "./concept-picture-field";

/** What a concept means, for all its terms. */
export function ConceptFields({
  primaryTerm,
  draft,
  uploadingPicture,
  pictureUrl,
  onUploadPicture,
  onUploadingPictureChange,
  onChange,
}: {
  /** Follows the source term, so people can't type here. */
  primaryTerm: string;
  draft: ConceptDraft;
  uploadingPicture: boolean;
  pictureUrl: (fileId: string) => string;
  /** Left out where the glossary can't hold pictures. */
  onUploadPicture?: UploadConceptPicture;
  onUploadingPictureChange: (uploading: boolean) => void;
  onChange: (patch: Partial<ConceptDraft>) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 border-b border-border pb-5 lg:border-e lg:border-b-0 lg:pe-5 lg:pb-0">
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.primaryTermLabel} />
        </FieldLabel>
        <Input value={primaryTerm} readOnly />
      </Field>
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.subjectLabel} />
        </FieldLabel>
        <Input
          value={draft.subject}
          onChange={(event) => onChange({ subject: event.target.value })}
        />
      </Field>
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.definitionLabel} />
        </FieldLabel>
        <Textarea
          value={draft.definition}
          onChange={(event) => onChange({ definition: event.target.value })}
        />
      </Field>
      {onUploadPicture ? (
        <ConceptPictureField
          name={primaryTerm}
          figure={draft.figure}
          uploading={uploadingPicture}
          pictureUrl={pictureUrl}
          onUpload={onUploadPicture}
          onUploadingChange={onUploadingPictureChange}
          onChange={(figure) => onChange({ figure })}
        />
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={draft.translatable}
          onCheckedChange={(checked) => onChange({ translatable: Boolean(checked) })}
        />
        <FormattedMessage {...messages.translatableLabel} />
      </label>
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.noteLabel} />
        </FieldLabel>
        <Textarea value={draft.note} onChange={(event) => onChange({ note: event.target.value })} />
      </Field>
      <Field density="compact">
        <FieldLabel>
          <FormattedMessage {...messages.urlLabel} />
        </FieldLabel>
        <Input value={draft.url} onChange={(event) => onChange({ url: event.target.value })} />
      </Field>
    </div>
  );
}
