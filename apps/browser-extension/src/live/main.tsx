import { render } from "preact";

import "../ui.css";

import { LivePanel } from "./live-panel";

const tabId = Number(new URLSearchParams(location.search).get("tab"));

render(<LivePanel tabId={tabId} />, document.getElementById("root")!);
