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
import { FormattedMessage, useIntl } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Rows } from "@/components/ui/layout/rows";
import { Textarea } from "@/components/ui/textarea";
import { Title } from "@/components/ui/typography";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";
import type { ConceptDraft } from "../glossary-concept-store";
import { ConceptPictureField, type UploadConceptPicture } from "./concept-picture-field";

/** What a concept means, for all its terms. */
export function ConceptFields({
  name,
  draft,
  uploadingPicture,
  pictureUrl,
  onUploadPicture,
  onUploadingPictureChange,
  onChange,
}: {
  /** The source term, which names the picture. */
  name: string;
  draft: ConceptDraft;
  uploadingPicture: boolean;
  pictureUrl: (fileId: string) => string;
  /** Left out where the glossary can't hold pictures. */
  onUploadPicture?: UploadConceptPicture;
  onUploadingPictureChange: (uploading: boolean) => void;
  onChange: (patch: Partial<ConceptDraft>) => void;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="section" spacing="2u" aria-label={intl.formatMessage(messages.aboutConcept)}>
      <Title tagName="h2" typographyRole="label-title">
        <FormattedMessage {...messages.aboutConcept} />
      </Title>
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
          name={name}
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
    </Rows>
  );
}
