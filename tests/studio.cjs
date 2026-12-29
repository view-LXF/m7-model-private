const { chromium } = require('playwright-core')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')

const root = path.resolve('Studio-69')
const url = pathToFileURL(path.join(root, 'index.html')).href
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json')))
const m7 = catalog.find(x => x.id === '25')
const requests = []
const errors = []
const log = console.log

async function check(browser) {
  const page = await browser.newPage({ offline: true, viewport: {width: 1440, height: 860} })
  page.setDefaultTimeout(60000)
  page.on('pageerror', e => { console.error(e); errors.push(e.message) })
  page.on('console', m => { if (['error','warning'].includes(m.type())) log(m.text().slice(0, 300)) })
  page.on('request', r => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
    if (r.url().includes('/data/')) requests.push(path.basename(r.url()))
  })
  const ready = (id, mode = 'view') => page.waitForSelector('#' + mode + '[data-ready="' + id + '"]')
  const click = id => page.locator('#' + id).click()
  const open = async hash => {
    await page.goto('about:blank')
    requests.length = 0
    await page.goto(url + hash)
  }

  assert.equal(catalog.length, 69)
  assert.equal(new Set(catalog.map(x => x.id)).size, 69)
  await open('')
  await ready('25')
  assert.deepEqual(requests.slice().sort(), ['25.js', ...m7.maps.map(k => 'map-' + k + '.js')].sort())
  const initial = ['index.html','studio.js','assets.js', ...requests.map(name => 'data/' + name)]
  const bytes = initial.reduce((n, file) => n + fs.statSync(path.join(root, file)).size, 0)
  log('M7 initial bytes:', bytes, requests)
  assert.ok(bytes < 12000000, 'M7 first open should stay below 12 MB')
  assert.equal(new URL(page.url()).hash, '#25')
  await click('cameraTop')
  await page.locator('#cameraDialog').waitFor()
  await click('shotCancel')
  await click('theme')
  await click('lighting')
  await page.selectOption('#pass', '2')
  await click('lightClose')
  await click('reset')
  const [file] = await Promise.all([page.waitForEvent('download'), click('download')])
  assert.equal(file.suggestedFilename(), m7.file)
  assert.equal(createHash('sha256').update(fs.readFileSync(await file.path())).digest('hex'), m7.sha256)
  log('Chrome rendered M7. Download SHA-256 matches.')

  await page.keyboard.press('/')
  await page.keyboard.insertText('ＡＫ－１２')
  await page.keyboard.press('Enter')
  await ready('08')
  const find = page.locator('#find')
  await find.fill('07')
  await find.press('Enter')
  await ready('07')
  assert.equal(requests.filter(name => name.startsWith('map-')).length, 5)
  await find.fill('12')
  await ready('12')
  await find.fill('不存在')
  assert.equal(await page.locator('.entry').count(), 0)
  await find.fill('腾龙')
  await find.press('Enter')
  await ready('15')
  await find.fill('')
  await page.locator('#view').focus()
  await page.evaluate(() => {
    for (let i=0; i<10; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowRight', repeat: true, bubbles: true
    }))
  })
  await ready('25')
  assert.equal(requests.some(name => /^(1[6-9]|2[0-4])\.js$/.test(name)), false)
  // Switching modes inside the search delay must target the new selection.
  await page.evaluate(() => {
    const input = document.getElementById('find')
    input.value = '复合弓'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    document.getElementById('stillMode').click()
  })
  await ready('69', 'photo')
  assert.equal(requests.includes('69.js'), false)
  await find.fill('M7')
  await find.press('Enter')
  await ready('25', 'photo')
  await click('macro')
  await ready('25-Detail', 'photo')
  await click('meshMode')
  await ready('25')
  log('Search, keyboard burst, switching and detail passed.')

  await page.setViewportSize({width:390,height:844})
  await open('#69/8k')
  await ready('69', 'photo')
  assert.deepEqual(requests, [])
  await click('menuBtn')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'close')
  await find.fill('m7')
  await find.press('Enter')
  await ready('25', 'photo')
  assert.equal(await page.locator('#drawer').isVisible(), false)
  assert.deepEqual(requests, [])
  log('Mobile viewport: still-only links loaded zero model or texture scripts.')

  const embedded = await page.evaluate(() => JSON.parse(document.getElementById('catalog').textContent))
  assert.deepEqual(embedded.map(x => x.id), catalog.map(x => x.id))
  const images = embedded.flatMap(x => [x.photo, x.extra].filter(Boolean))
  assert.equal(new Set(images).size, 70)
  for (const src of images) {
    const dimensions = await page.evaluate(async src => {
      const img = new Image()
      await new Promise((resolve, reject) => {img.onload = resolve; img.onerror = reject; img.src = src})
      return [img.naturalWidth, img.naturalHeight]
    }, src)
    assert.equal(Math.max(...dimensions), 7680, src)
  }
  log('70 original images loaded at 7680 px long edge.')
  for (let i = 0; i < catalog.length; i++) {
    const expected = catalog[i]
    const result = await page.evaluate(async item => {
      const hash = async buffer => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),
        b => b.toString(16).padStart(2,'0')).join('')
      const [scene, file] = await Promise.all([getGLB(item), exportGLB(item)])
      return [scene.byteLength, file.size, await hash(scene), await hash(await file.arrayBuffer())]
    }, embedded[i])
    assert.deepEqual(result, [expected.bytes, expected.bytes, expected.sha256, expected.sha256], expected.id)
  }
  assert.equal(requests.filter(s => s.startsWith('map-')).length, 5)
  assert.equal(requests.filter(s => /^\d\d\.js$/.test(s)).length, 69)
  log('69/69 rendering buffers and 69/69 exported blobs verified, 5 texture requests total.')
  await page.evaluate(() => { location.hash = '#07' })
  await ready('07')
  assert.equal(await page.locator('#title').textContent(), 'AKM')
  assert.equal(await page.locator('#download').isEnabled(), true)
  assert.deepEqual(errors, [])
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']})
  try {
    log('Chrome', browser.version())
    await check(browser)
  } finally { await browser.close() }
}
run().catch(error => {console.error(error); process.exitCode = 1})
