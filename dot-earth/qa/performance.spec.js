const { test, expect, chromium } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const fileUrl = pathToFileURL(path.resolve(__dirname, "..", "index.html")).href;

test("dotted Earth keeps animation frame p95 below 25ms", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(fileUrl, { waitUntil: "load" });
  await page.waitForTimeout(700);

  const intervals = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const samples = [];
        let previous = performance.now();

        function sample(now) {
          samples.push(now - previous);
          previous = now;

          if (samples.length < 120) {
            requestAnimationFrame(sample);
          } else {
            resolve(samples);
          }
        }

        requestAnimationFrame(sample);
      }),
  );

  intervals.sort((left, right) => left - right);
  const p95 = intervals[Math.floor(intervals.length * 0.95)];
  expect(
    p95,
    `Expected smooth interaction, but the p95 frame interval was ${p95.toFixed(1)}ms`,
  ).toBeLessThan(25);
  await context.close();
  await browser.close();
});
