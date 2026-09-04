const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function captureScreenshots() {
  const outputDir = path.join(__dirname, 'rxsync_screens');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  console.log('Launching browser to capture RxSync app screenshots...');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 2, // High resolution crisp DPI screenshot
  });

  const page = await context.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });

  // 1. Capture Full Bill Demo POS Widget
  console.log('Capturing POS Demo Widget...');
  const posWidget = page.locator('#demo');
  if (await posWidget.count() > 0) {
    await posWidget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await posWidget.screenshot({ path: path.join(outputDir, 'pos_demo_widget.png') });
  }

  // 2. Capture Calculator Savings Widget
  console.log('Capturing Calculator Widget...');
  const calcWidget = page.locator('#calculator');
  if (await calcWidget.count() > 0) {
    await calcWidget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await calcWidget.screenshot({ path: path.join(outputDir, 'calculator_widget.png') });
  }

  // 3. Capture Tabbed Features Matrix
  console.log('Capturing Features Matrix...');
  const featuresWidget = page.locator('#features-tabbed');
  if (await featuresWidget.count() > 0) {
    await featuresWidget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await featuresWidget.screenshot({ path: path.join(outputDir, 'features_widget.png') });
  }

  await browser.close();
  console.log('Successfully captured RxSync app screenshots!');
}

captureScreenshots().catch(err => {
  console.error('Error capturing screenshots:', err);
  process.exit(1);
});
