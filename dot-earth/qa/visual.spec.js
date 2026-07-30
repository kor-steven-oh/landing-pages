const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const projectRoot = path.resolve(__dirname, "..");
const evidenceRoot = path.join(projectRoot, ".omo", "evidence", "dotted-earth", "final");
const actualUrl = "http://127.0.0.1:4173/";
const fileUrl = pathToFileURL(path.join(projectRoot, "index.html")).href;
const viewports = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "tablet-768", width: 768, height: 900 },
  { name: "desktop-1280", width: 1280, height: 800 },
];

async function canvasMetrics(page) {
  return page.locator("#sphere-canvas").evaluate((canvas) => {
    const context = canvas.getContext("2d");
    const { width, height } = canvas;
    const pixels = context.getImageData(0, 0, width, height).data;
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;
    let checksum = 0;
    let brightPixels = 0;
    let bluePixels = 0;

    for (let index = 0; index < pixels.length; index += 4) {
      const luminance = pixels[index] + pixels[index + 1] + pixels[index + 2];

      if (luminance > 24) {
        const pixel = index / 4;
        const x = pixel % width;
        const y = Math.floor(pixel / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        checksum = (checksum + luminance * ((pixel % 97) + 1)) % 2_147_483_647;
      }

      if (luminance > 420) {
        brightPixels += 1;
      }

      if (pixels[index + 2] > pixels[index] * 1.15 && luminance > 30) {
        bluePixels += 1;
      }
    }

    return {
      width: right - left + 1,
      height: bottom - top + 1,
      checksum,
      brightPixels,
      bluePixels,
    };
  });
}

for (const viewport of viewports) {
  test(`captures dotted Earth at ${viewport.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      reducedMotion: "reduce",
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto(actualUrl, { waitUntil: "networkidle" });
    await expect(page).toHaveTitle("Dotted 3D Earth");
    await expect(page.locator(".instruction")).toHaveText("Scroll & Drag");
    await expect(page.locator("#sphere-canvas")).toBeVisible();
    const instructionBox = await page.locator(".instruction").boundingBox();
    expect(instructionBox?.width).toBeGreaterThan(150);
    await page.waitForTimeout(700);
    await page.screenshot({
      path: path.join(evidenceRoot, `${viewport.name}.png`),
    });

    const canvasSize = await page.locator("#sphere-canvas").evaluate((canvas) => ({
      width: canvas.width,
      height: canvas.height,
    }));
    expect(canvasSize).toEqual({ width: viewport.width, height: viewport.height });
    const metrics = await canvasMetrics(page);
    expect(metrics.brightPixels).toBeGreaterThan(100);
    expect(metrics.bluePixels).toBeGreaterThan(100);
    expect(pageErrors).toEqual([]);
    await context.close();
  });
}

test("drag, wheel, keyboard, and reset controls change the live sphere", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(actualUrl, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);

  const initial = await canvasMetrics(page);
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.move(760, 470, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const dragged = await canvasMetrics(page);
  expect(dragged.checksum).not.toBe(initial.checksum);

  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(700);
  const zoomed = await canvasMetrics(page);
  expect(zoomed.width).toBeGreaterThan(initial.width);

  await page.locator("#particle-experience").focus();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(700);
  const keyboardRotated = await canvasMetrics(page);
  expect(keyboardRotated.checksum).not.toBe(zoomed.checksum);

  await page.mouse.dblclick(640, 400);
  await page.waitForTimeout(700);
  const reset = await canvasMetrics(page);
  expect(Math.abs(reset.width - initial.width)).toBeLessThanOrEqual(2);
  expect(Math.abs(reset.height - initial.height)).toBeLessThanOrEqual(2);
  await context.close();
});

test("opens directly from the local index.html file", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(fileUrl, { waitUntil: "load" });
  await page.waitForTimeout(700);
  await expect(page).toHaveTitle("Dotted 3D Earth");
  const metrics = await canvasMetrics(page);
  expect(metrics.brightPixels).toBeGreaterThan(100);
  expect(metrics.bluePixels).toBeGreaterThan(100);
  expect(pageErrors).toEqual([]);
  await context.close();
});
