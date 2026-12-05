import { Button, Muted, Text, Textbox, VerticalSpace } from "@create-figma-plugin/ui";

import { TextButton } from "../text-button";
import type { DesignContextController } from "./design-context-controller";

type KeyLinkerProps = { controller: DesignContextController; disabled: boolean };

/** Manual link for one selected layer: search keys, pick one, or unlink. */
export function KeyLinker({ controller, disabled }: KeyLinkerProps) {
  const linking = controller.linking.value;
  if (!linking) {
    return (
      <TextButton disabled={disabled} onClick={() => void controller.startLinking()}>
        Link the selected layer to a string…
      </TextButton>
    );
  }

  const results = controller.results.value;
  return (
    <div className="designLinker">
      <Text>
        <Muted>Link “{linking.text.slice(0, 60)}”</Muted>
        {linking.link ? <Muted> (now {linking.link.key})</Muted> : null}
      </Text>
      <VerticalSpace space="extraSmall" />
      <div className="pageFieldRow">
        <div className="pageFieldSelect">
          <Textbox
            spellCheck={false}
            value={controller.query.value}
            onValueInput={(value: string) => (controller.query.value = value)}
            disabled={disabled}
            placeholder="Search string name or text"
          />
        </div>
        <Button secondary disabled={disabled} onClick={() => void controller.search()}>
          Search
        </Button>
      </div>
      {results.length > 0 ? (
        <ul className="designKeyResults">
          {results.map((key) => (
            <li key={key.id}>
              <button
                type="button"
                className="designKeyResult"
                disabled={disabled}
                onClick={() => void controller.linkTo(key)}
              >
                <span className="designKeyName">{key.key}</span>
                <span className="designKeySource">{key.sourceText}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <VerticalSpace space="extraSmall" />
      <div className="inlineActions">
        {linking.link ? (
          <TextButton danger disabled={disabled} onClick={() => void controller.linkTo(null)}>
            Unlink
          </TextButton>
        ) : null}
        <TextButton onClick={() => controller.cancelLinking()}>Cancel</TextButton>
      </div>
    </div>
  );
}
