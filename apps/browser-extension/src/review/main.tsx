import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

import type { Capture } from "../capture/types";
import { askBackground } from "../messages";
import "../ui.css";

import { HistoryList } from "./history-list";
import { ProjectFields } from "./project-fields";
import { Review } from "./review";
import { useProject } from "./use-project";

const captureId = new URLSearchParams(location.search).get("capture");

function Home({ gone }: { gone: boolean }) {
  const project = useProject();
  return (
    <main class="plain groups">
      <div class="pair">
        <h1>{gone ? "This capture is gone" : "Hyperlocalise Capture"}</h1>
        <p>
          {gone
            ? "Captures are only kept while their page is open. Go back to the website and capture it again."
            : "Open a website and choose the Hyperlocalise button in the toolbar to capture it."}
        </p>
      </div>
      <ProjectFields project={project} />
      <HistoryList />
    </main>
  );
}

function App() {
  const [capture, setCapture] = useState<Capture | null | undefined>(captureId ? undefined : null);
  useEffect(() => {
    if (!captureId) return;
    void askBackground({ type: "take", id: captureId }).then((response) =>
      setCapture((response.ok && response.capture) || null),
    );
  }, []);

  if (capture === undefined) return null;
  if (capture === null) return <Home gone={captureId !== null} />;
  return <Review capture={capture} onCapture={setCapture} />;
}

render(<App />, document.getElementById("root")!);
