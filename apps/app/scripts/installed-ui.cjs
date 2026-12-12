// Only run against the fresh installation on the disposable Windows CI machine.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { setTimeout: delay } = require("node:timers/promises");

async function check() {
  assert.equal(process.env.RUNNER_OS, "Windows");
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  const directory = path.join(process.env.RUNNER_TEMP, "ui-checks");
  await fs.mkdir(directory, { recursive: true });
  const errors = [];
  let browser;
  for (let attempt = 0; attempt < 60 && !browser; attempt++) {
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9321", { timeout: 3000 });
    } catch (error) {
      if (attempt === 59) throw error;
      await delay(500);
    }
  }
  const pages = () =>
    browser
      .contexts()
      .flatMap((context) => context.pages())
      .filter((page) => /^https?:\/\/tauri\.localhost\//.test(page.url()));
  async function pageFor(panel) {
    for (let i = 0; i < 60; i++) {
      const page = pages().find((page) => new URL(page.url()).searchParams.has("panel") === panel);
      if (page) {
        page.setDefaultTimeout(15000);
        page.on("pageerror", (error) => errors.push(error.message));
        return page;
      }
      await delay(250);
    }
    throw Error(
      "Voicela window missing. Found " +
        pages()
          .map((p) => p.url())
          .join(", "),
    );
  }
  async function capture(page, name) {
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(directory, name + ".png"), timeout: 7000 });
  }
  const click = (scope, name) => scope.getByRole("button", { name, exact: true }).first().click();
  try {
    const main = await pageFor(false);
    const setup = main.getByRole("dialog");
    await setup.getByLabel("Your name").fill("Karm");
    await click(setup, "Continue");
    await click(setup, "Continue");
    await setup.getByRole("switch", { name: "Notes" }).check();
    await setup.getByRole("switch", { name: "File search" }).check();
    await click(setup, "Continue");
    await setup.getByLabel("Practice").fill("Practice only");
    await click(setup, "Finish setup");
    await setup.waitFor({ state: "hidden" });
    console.log("Completed guided setup.");
    await capture(main, "dashboard");
    await click(main, "Open panel");
    const panel = await pageFor(true);
    const field = panel.getByLabel("Panel request");
    async function ask(text) {
      await field.fill(text);
      await field.press("Enter");
      await panel.locator(".action-card").first().waitFor();
    }
    await ask("Create note Trip: Pack my camera");
    await click(panel, "Edit draft");
    await panel.getByRole("textbox", { name: "Text", exact: true }).fill("Pack my camera and charger");
    await click(panel, "Save changes");
    await panel.getByText("Pack my camera and charger", { exact: true }).waitFor();
    await click(panel, "Run plan");
    await panel.getByText("Save note on this device?").waitFor();
    await capture(panel, "approval");
    assert.ok(
      await panel.evaluate(
        () => document.querySelector(".notch").getBoundingClientRect().height <= innerHeight + 1,
      ),
      "Panel clipped",
    );
    await click(panel, "Approve");
    await panel.getByText(/Note saved in Voicela/).waitFor();
    console.log("Edited, reviewed and saved a real note through the panel.");
    await ask("Create note Skip: Cancel this note");
    await click(panel, "Run plan");
    await panel.getByText("Save note on this device?").waitFor();
    await click(panel, "Cancel");
    await panel.getByText(/Remaining steps cancelled/).waitFor();
    console.log("Cancelled second note.");
    await ask("Draft message to Maya saying I will be there at five");
    await panel.getByText("Preview only").waitFor();
    await capture(panel, "message");
    await click(panel, "Cancel");
    await panel.locator(".action-card").waitFor({ state: "hidden" });
    const folder = path.join(process.env.USERPROFILE, "Documents");
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, "voicela-checklist.txt"), "Packing list", { flag: "wx" });
    await ask("Find voicela-checklist.txt");
    await click(panel, "Run plan");
    await panel.getByText("voicela-checklist.txt", { exact: true }).first().waitFor();
    await panel.getByText("12 B", { exact: true }).first().waitFor();
    await capture(panel, "files");
    await click(panel, "Hide voice panel");
    await click(main.locator("nav[aria-label=Workspace]"), "History");
    await main.locator(".entry").getByText("Pack my camera and charger", { exact: true }).waitFor();
    assert.equal(await main.locator(".entry").getByText("Cancel this note", { exact: true }).count(), 0);
    await capture(main, "history");
    assert.deepEqual(errors, []);
    console.log("Verified file metadata, message preview and saved note history.");
  } catch (error) {
    for (const [i, page] of pages().entries()) {
      console.log(page.url(), (await page.locator("body").innerText({ timeout: 3000 })).slice(-1500));
      await capture(page, "failure-" + i).catch(() => {});
    }
    throw error;
  } finally {
    await browser.close();
  }
}
check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
