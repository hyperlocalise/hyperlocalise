import {
  Button,
  Checkbox,
  Columns,
  IconButton,
  IconRefresh16,
  Muted,
  Text,
  VerticalSpace,
} from "@create-figma-plugin/ui";
import { useEffect } from "preact/hooks";

import { FormField } from "../form-field";
import { FieldSkeleton } from "../loading-skeleton";
import { useStore } from "../store/store-context";
import {
  loadVariableCollections,
  sendVariableCollections,
  syncVariableTranslations,
  toggleVariableCollection,
} from "../store/variables-actions";
import { TooltipWrap } from "../tooltip-wrap";

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * String variables: send each collection's default mode, then write translations back as one
 * mode per language. Layers bound to the variables switch language with the mode.
 */
export function VariablesTab() {
  const store = useStore();
  const busy = store.busy.value;
  const loading = store.variablesLoading.value;
  const collections = store.variableCollections.value;
  const selected = store.selectedCollectionIds.value;

  useEffect(() => {
    void loadVariableCollections(store);
  }, [store]);

  return (
    <>
      <FormField label="String variable collections">
        <div className="languageListHeader">
          <Text>
            <Muted>The default mode holds the original text.</Muted>
          </Text>
          <TooltipWrap label="Reload collections">
            <IconButton
              aria-label="Reload collections"
              disabled={loading || busy != null}
              onClick={() => void loadVariableCollections(store)}
            >
              <IconRefresh16 />
            </IconButton>
          </TooltipWrap>
        </div>
        {loading && collections.length === 0 ? (
          <FieldSkeleton />
        ) : collections.length === 0 ? (
          <Text>
            <Muted>
              This file has no local collections with string variables. Library variables and color,
              number and boolean variables are not translated.
            </Muted>
          </Text>
        ) : (
          <div className="optionList">
            {collections.map((collection) => (
              <Checkbox
                key={collection.id}
                value={selected.includes(collection.id)}
                disabled={busy != null}
                onValueChange={() => toggleVariableCollection(store, collection.id)}
              >
                <Text>
                  {collection.name}{" "}
                  <Muted>
                    · {plural(collection.stringCount, "string")}
                    {collection.modeNames.length > 0
                      ? ` · modes ${collection.modeNames.join(", ")}`
                      : ""}
                  </Muted>
                </Text>
              </Checkbox>
            ))}
          </div>
        )}
      </FormField>
      <VerticalSpace space="medium" />
      <Columns space="extraSmall">
        <Button
          fullWidth
          secondary
          disabled={busy != null || selected.length === 0}
          loading={busy === "variables"}
          onClick={() => void sendVariableCollections(store)}
        >
          Send to Hyperlocalise
        </Button>
        <Button
          fullWidth
          disabled={busy != null || selected.length === 0}
          onClick={() => void syncVariableTranslations(store)}
        >
          Sync into modes
        </Button>
      </Columns>
      <div className="fieldDescription">
        <Text>
          <Muted>
            Sync adds or updates a mode per project language, named by its code, such as de or
            fr-CA. The default mode is never changed. Labels, context and the character limit come
            from Upload options.
          </Muted>
        </Text>
      </div>
    </>
  );
}
