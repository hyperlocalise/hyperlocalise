import {
  Bold,
  Button,
  Container,
  Muted,
  Text,
  Textbox,
  VerticalSpace,
} from "@create-figma-plugin/ui";

import { FormField } from "../form-field";
import {
  cancelSignIn,
  connectWithOauth,
  connectWithToken,
  reopenSignIn,
} from "../store/connect-actions";
import { useStore } from "../store/store-context";
import { TextButton } from "../text-button";
import { Notice } from "./notice";

function SignInWaiting() {
  const store = useStore();
  return (
    <div className="signInWaiting" aria-live="polite">
      <Text>
        <Bold>Finish signing in in your browser</Bold>
      </Text>
      <Text>
        <Muted>This panel updates once you approve access.</Muted>
      </Text>
      <div className="inlineActions">
        <TextButton onClick={() => reopenSignIn(store)}>Open sign-in page again</TextButton>
        <TextButton onClick={() => cancelSignIn(store)}>Cancel</TextButton>
      </div>
    </div>
  );
}

function ConnectionTokenForm() {
  const store = useStore();
  const busy = store.busy.value != null;
  const draft = store.tokenDraft.value;
  return (
    <>
      <VerticalSpace space="medium" />
      <FormField
        label="Connection token (localhost)"
        hint="On localhost, open Integrations → Figma and copy the token."
      >
        <Textbox
          password
          spellCheck={false}
          value={draft}
          onValueInput={(value: string) => (store.tokenDraft.value = value)}
          disabled={busy}
          placeholder="hl_figma_…"
        />
      </FormField>
      <VerticalSpace space="small" />
      <Button
        fullWidth
        secondary
        onClick={() => void connectWithToken(store)}
        disabled={busy || draft.trim().length === 0}
      >
        Connect with token
      </Button>
    </>
  );
}

export function ConnectScreen() {
  const store = useStore();
  const busy = store.busy.value;
  const waiting = store.signInUrl.value != null;
  return (
    <div className="body projectScreenTop">
      <Container space="small">
        <Text>
          <Muted>
            Translate the text in this file with your Hyperlocalise workspace, then put each
            language back onto the design.
          </Muted>
        </Text>
        <VerticalSpace space="small" />
        {waiting ? (
          <SignInWaiting />
        ) : (
          <Button
            fullWidth
            onClick={() => void connectWithOauth(store)}
            disabled={busy != null}
            loading={busy === "login"}
          >
            Connect Hyperlocalise
          </Button>
        )}
        {store.allowConnectionToken.value && !waiting ? <ConnectionTokenForm /> : null}
        <VerticalSpace space="small" />
        <Notice />
        <VerticalSpace space="small" />
      </Container>
    </div>
  );
}
