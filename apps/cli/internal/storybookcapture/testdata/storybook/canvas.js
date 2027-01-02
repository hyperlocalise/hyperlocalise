// The stories of the stand-in Storybook. See iframe.html.
const query = new URLSearchParams(location.search);
const storyId = query.get("id");
const globals = Object.fromEntries(
  (query.get("globals") ?? "").split(";").filter(Boolean).map((pair) => pair.split(":")),
);
const root = document.getElementById("storybook-root");
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const settings = {
  version: 1,
  storyId,
  title: "Shop/Cart",
  name: storyId,
  skip: false,
  viewports: [{ width: 400, height: null }],
  keyAttribute: "data-i18n-key",
  sourcePathAttribute: "data-i18n-source-path",
  sourcePath: "lang/en.json",
  bindings: [],
  locales: [{ locale: null, globals: {} }],
  variants: [{ name: "default", globals: {} }],
  exclude: [],
  redact: [],
};

const stories = {
  async "shop-cart--page"() {
    settings.viewports = [{ width: 400, height: null }, { width: 800, height: 600 }];
    settings.variants = [
      { name: "default", globals: {} },
      { name: "dark", globals: { theme: "dark" } },
    ];
    settings.bindings = [
      { key: "cart.total", selector: "#total", sourcePath: "lang/totals.json" },
      { key: "cart.gone", selector: "#gone", sourcePath: null },
    ];
    // Shared by every page of a browser context, as theme libraries do.
    localStorage.setItem("theme", globals.theme ?? "light");
    addEventListener("storage", (event) => (document.documentElement.dataset.theme = event.newValue));
    document.documentElement.dataset.theme = globals.theme ?? "light";
    root.innerHTML = `
      <div class="box brand" data-i18n-key="cart.title">Cart</div>
      <button data-i18n-key="cart.edit">Edit</button>
      <button data-i18n-key="cart.edit">Edit</button>
      <p id="total">Total $5</p>
      <p id="note"></p>`;
    const style = document.head.appendChild(document.createElement("style"));
    style.sheet.insertRule("#total { font-weight: 700; padding-left: 24px }");
    // What a play function does, once the story has rendered.
    await pause(50);
    document.getElementById("note").innerHTML = '<span data-i18n-key="cart.note">Gift note</span>';
  },
  "shop-cart--dialog"() {
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.innerHTML = '<h2 data-i18n-key="dialog.title">Pay now?</h2>';
    dialog.showModal();
  },
  "shop-cart--private"() {
    settings.exclude = [".debug"];
    settings.redact = [".customer"];
    root.innerHTML = `
      <p data-i18n-key="cart.title" onclick="secretHandler()">Cart</p>
      <p class="customer" title="secret-title">secret name</p>
      <input value="secret-attribute" placeholder="Search" />
      <textarea>secret-textarea</textarea>
      <input type="hidden" value="secret-hidden" />
      <div contenteditable="true">secret-editable</div>
      <a href="/account?session=secret-link">Account</a>
      <div class="debug">secret-debug</div>
      <!-- secret-comment -->
      <script type="application/json">{"key":"secret-script"}</script>`;
    root.querySelector("input").value = "secret-typed";
  },
  "states--no-strings"() {
    root.textContent = "Nothing to translate";
  },
  "states--off"() {
    settings.skip = true;
  },
  "states--throws"() {
    throw new Error("boom");
  },
  "states--never-ready": () => new Promise(() => {}),
  "states--no-match"() {
    settings.bindings = [{ key: "cart.gone", selector: "#gone", sourcePath: null }];
  },
};

async function draw() {
  const canvas = { version: 1, state: { status: "pending", storyId } };
  window.__HYPERLOCALISE_STORYBOOK__ = canvas;
  if (storyId === "states--invalid") {
    canvas.state = {
      status: "invalid",
      storyId,
      problems: [{ code: "invalid_type", path: "hyperlocalise.viewports", message: "must be an array" }],
    };
    return;
  }
  try {
    await stories[storyId]();
    canvas.state = { status: "ready", storyId, settings };
  } catch (error) {
    canvas.state = { status: "failed", storyId, error: { message: error.message } };
  }
}

void draw();
