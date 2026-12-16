const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const path = require('node:path')
const { chromium } = require('@playwright/test')

const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4173'
let server
const reachable = async () => { try { return (await fetch(url)).ok } catch { return false } }

async function main() {
  if (!await reachable()) {
    server = spawn(process.execPath, [path.join(__dirname, 'preview-server.js')], { stdio: 'ignore', env: { ...process.env, PORT: String(new URL(url).port || 4173) } })
    for (let attempt = 0; attempt < 40 && !await reachable(); attempt++) await new Promise((resolve) => setTimeout(resolve, 250))
    assert(await reachable(), `Preview did not start at ${url}. Run npm run preview and retry.`)
  }
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Hear it. Find it. Display it.' }).waitFor()
    const input = page.getByPlaceholder('Try: John chapter three verse sixteen')
    await input.fill('John 3:16')
    await page.getByRole('button', { name: 'Analyze' }).click()
    await page.locator('.live-verse h3').waitFor({ timeout: 15000 })
    assert.equal(await page.locator('.live-verse h3').innerText(), 'John 3:16')
    assert.match(await page.locator('.live-verse p').innerText(), /everlasting life/)
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    await page.getByRole('button', { name: 'Send live', exact: true }).click()
    await page.getByPlaceholder('Add context, action items, or a summary…').fill('Browser smoke notes.')
    await page.getByText('Saved locally', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'New session' }).click()
    await page.getByRole('button', { name: 'Session history' }).click()
    await page.locator('.live-history-row button').first().click()
    assert.equal(await page.getByPlaceholder('Add context, action items, or a summary…').inputValue(), 'Browser smoke notes.')
    await input.fill('The Lord is my shepherd')
    await page.getByRole('button', { name: 'Analyze' }).click()
    await page.locator('.live-verse h3').filter({ hasText: 'Psalms 23:1' }).waitFor({ timeout: 15000 })
    await page.setViewportSize({ width: 390, height: 844 })
    const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, grid: document.querySelector('.live-grid')?.getBoundingClientRect().right || 0 }))
    assert.equal(dimensions.scroll, dimensions.width)
    assert(dimensions.grid <= dimensions.width, `Live Scripture grid extends beyond mobile viewport: ${JSON.stringify(dimensions)}`)
    assert.deepEqual(errors, [])
    console.log('Browser smoke passed: KJV reference, quotation, preview/live, notes/history, and mobile layout.')
  } finally { await browser.close() }
}

main().catch((error) => { console.error(error); process.exitCode = 1 }).finally(() => { if (server) server.kill() })
