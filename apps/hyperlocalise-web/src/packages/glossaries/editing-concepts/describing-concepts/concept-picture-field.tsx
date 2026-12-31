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
import { useId, useState } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { FileDropArea, FilePickerButton } from "@/components/ui/file-drop-area";
import { formatFileSize } from "@/components/ui/format-file-size";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { useViewOnly } from "@/components/ui/view-only-fields";
import {
  GLOSSARY_PICTURE_ACCEPT,
  GLOSSARY_PICTURE_MAX_BYTES,
  storedGlossaryPictureId,
} from "@/packages/glossaries/showing-pictures/glossary-picture";
import { ConceptPicture } from "@/packages/glossaries/showing-pictures/concept-picture";

import { glossaryConceptEditorMessages as messages } from "../glossary-concept-editor.messages";

/** Stores a picture and gives its id. Rejects with an error whose message says why. */
export type UploadConceptPicture = (file: File) => Promise<{ id: string }>;

/** The picture of a concept: what it shows, and to add, replace or remove it. */
export function ConceptPictureField({
  name,
  figure,
  uploading,
  pictureUrl,
  onUpload,
  onUploadingChange,
  onChange,
}: {
  /** The concept's primary term. */
  name: string;
  /** A stored picture, an address on another site, or blank. */
  figure: string;
  uploading: boolean;
  /** Where to load a stored picture from. */
  pictureUrl: (fileId: string) => string;
  onUpload: UploadConceptPicture;
  onUploadingChange: (uploading: boolean) => void;
  onChange: (figure: string) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const viewOnly = useViewOnly();
  const [error, setError] = useState<string | null>(null);
  const storedId = storedGlossaryPictureId(figure);

  if (viewOnly && !figure) return null;

  const upload = async (file: File) => {
    setError(null);
    onUploadingChange(true);
    try {
      onChange((await onUpload(file)).id);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : intl.formatMessage(messages.addPictureFailed),
      );
    }
    onUploadingChange(false);
  };
  const files = {
    accept: GLOSSARY_PICTURE_ACCEPT,
    maxSize: GLOSSARY_PICTURE_MAX_BYTES,
    onFiles: ([file]: File[]) => void (file && upload(file)),
  };

  if (!figure) {
    return (
      <Field density="compact">
        <FieldLabel htmlFor={id}>
          <FormattedMessage {...messages.pictureLabel} />
        </FieldLabel>
        <FileDropArea
          {...files}
          id={id}
          size="compact"
          busy={uploading}
          error={error}
          title={intl.formatMessage(uploading ? messages.addingPicture : messages.dropPicture)}
          hint={intl.formatMessage(messages.pictureHint, {
            limit: formatFileSize(intl, GLOSSARY_PICTURE_MAX_BYTES),
          })}
        />
      </Field>
    );
  }

  return (
    <Field density="compact">
      <FieldTitle>
        <FormattedMessage {...messages.pictureLabel} />
      </FieldTitle>
      {storedId ? (
        <ConceptPicture
          name={name}
          imageUrl={pictureUrl(storedId)}
          fallback={
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.pictureNotLoaded} />
            </Text>
          }
        />
      ) : (
        // Opened only by hand: loading it would tell the other site who works on this term.
        <Text size="small" breakBehavior="word">
          {figure}
        </Text>
      )}
      {viewOnly ? null : (
        <Row spacing="1u" spacingY="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <FilePickerButton {...files} disabled={uploading}>
            <FormattedMessage {...(uploading ? messages.addingPicture : messages.replacePicture)} />
          </FilePickerButton>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={uploading}
            onClick={() => {
              setError(null);
              onChange("");
            }}
          >
            <TrashIcon />
            <FormattedMessage {...messages.removePicture} />
          </Button>
        </Row>
      )}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}
