// Opens one window for run.ts. Iris is not involved: this measures its Electron version.
const { app, BrowserWindow } = require("electron");

app.setPath("userData", process.env.BENCH_PROFILE);
app.whenReady().then(() => {
  const window = new BrowserWindow({ webPreferences: { sandbox: true, contextIsolation: true } });
  void window.loadURL(process.env.BENCH_ORIGIN);
});
app.on("window-all-closed", () => app.quit());
