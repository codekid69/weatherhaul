import { expect, type Page, test } from '@playwright/test'

const sign = (page: Page) => page.getByRole('region', { name: 'Recommendation' })
const routes = (page: Page) => page.getByRole('list', { name: 'Routes, best first' })
const slider = (page: Page) => page.getByRole('slider', { name: 'Hours after departure' })

/** The simulated storm gives the same weather every day, so the results can be checked. */
async function runStorm(page: Page) {
  await page.goto('/')
  await choose(page, 'From', 'Dallas', /Dallas.*Texas/)
  await choose(page, 'To', 'Houston', /Houston.*Texas/)
  await page.getByRole('button', { name: 'Tomorrow 6 AM' }).click()
  await page.getByText('More options').click()
  await page.getByLabel('Simulate a storm').check()
  await page.getByRole('button', { name: 'Compare routes' }).click()
  await expect(sign(page)).toBeVisible()
}

async function choose(page: Page, field: string, text: string, option: RegExp) {
  await page.getByRole('combobox', { name: field }).fill(text)
  await page.getByRole('option', { name: option }).first().click()
}

test('a typed trip on live weather gives three routes and a recommendation', async ({ page }) => {
  await page.goto('/')
  await choose(page, 'From', 'Memphis', /Memphis.*Tennessee/)
  await choose(page, 'To', 'Nashville', /Nashville.*Tennessee/)
  await page.getByLabel('Load weight').fill('20000')
  await page.getByText('50 mi').click()
  await page.getByRole('button', { name: 'Compare routes' }).click()

  await expect(sign(page)).toContainText(/Take|Do not depart/)
  await expect(routes(page).getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText('Memphis to Nashville')).toBeVisible()
})

test('the storm sends the truck around it, and says why', async ({ page }) => {
  await runStorm(page)
  await expect(sign(page)).toContainText('fewer No Travel miles than route')
  await expect(page.getByText('Simulated storm, not a forecast')).toBeVisible()
  await expect(routes(page).getByRole('listitem').first()).not.toContainText('No Travel')
})

test('dragging the slider repaints the map without asking the server', async ({ page }) => {
  await runStorm(page)
  const calls: string[] = []
  page.on('request', (r) => r.url().includes('/api/') && calls.push(r.url()))
  await slider(page).focus()
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
  await expect(page.getByText('10 h after departure')).toBeVisible()
  expect(calls).toEqual([])
})

test('choosing a checkpoint opens it on the map at its arrival time', async ({ page }) => {
  await runStorm(page)
  await page.getByRole('button', { name: 'Show mile 75 on the map' }).click()
  await expect(page.locator('.checkpoint-card')).toContainText('Mile 75')
  await expect(slider(page)).not.toHaveValue('0')
})

test('choosing another route shows its checkpoints', async ({ page }) => {
  await runStorm(page)
  await routes(page).getByRole('button').nth(1).click()
  await expect(page.getByRole('heading', { name: 'Checkpoints on route B' })).toBeVisible()
})

test('the link alone restores the plan', async ({ page }) => {
  await runStorm(page)
  const before = await sign(page).innerText()
  await page.reload()
  await expect(sign(page)).toBeVisible()
  expect(await sign(page).innerText()).toBe(before)
})

test('an empty form says what is missing', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Load weight').fill('')
  await page.getByRole('button', { name: 'Compare routes' }).click()
  await expect(page.getByText('Choose a place from the list.')).toHaveCount(2)
  await expect(page.getByText(/Enter a weight from 0/)).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'From' })).toBeFocused()
})

test('swapping and fast typing never pick a place the driver did not choose', async ({ page }) => {
  await page.goto('/')
  const [from, to] = ['From', 'To'].map((name) => page.getByRole('combobox', { name }))
  await from.fill('Dallas')
  await page
    .getByRole('option', { name: /Dallas.*Texas/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Swap origin and destination' }).click()
  await expect(from).toHaveValue('')
  await expect(to).toHaveValue(/Dallas/)

  await from.fill('Memphis')
  await expect(page.getByRole('option', { name: /Memphis/ }).first()).toBeVisible()
  await from.fill('Houston')
  await from.press('Enter')
  await expect(from).not.toHaveValue(/Memphis/)
})

test('the weather layer can be changed from the keyboard', async ({ page }) => {
  await runStorm(page)
  await page.getByRole('radio', { name: 'Risk' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Wind' })).toBeChecked()
  // 55 normally, 45 under this load. Phones hide the ranges to leave room for the map.
  await expect(page.getByText('45 mph and up')).toBeAttached()
})

test('the map stays on the United States', async ({ page }) => {
  test.skip(
    test.info().project.name === 'phone',
    'phones pinch, and show the map once there is a trip',
  )
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zoom out' })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
})

test('a bad forecast offers a better departure in one press', async ({ page }) => {
  await runStorm(page)
  const before = page.url()
  await page.getByRole('button', { name: /^Leave .* instead/ }).click()
  await expect(page).not.toHaveURL(before)
  await expect(sign(page)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Leave .* instead/ })).toHaveCount(0)
})

test('rest breaks push a long trip past a day', async ({ page }) => {
  await page.goto('/')
  await choose(page, 'From', 'Chicago', /Chicago.*Illinois/)
  await choose(page, 'To', 'Denver', /Denver.*Colorado/)
  await page.getByText('More options').click()
  await page.getByLabel('Add rest breaks').check()
  await page.getByRole('button', { name: 'Compare routes' }).click()
  await expect(sign(page)).toBeVisible()
  await expect(routes(page).getByRole('listitem').first()).toContainText(/2\d\sh/)
  await expect(page.getByText('Arrivals include rest breaks for one driver.')).toBeVisible()
})

test('a new load weight replaces the old one', async ({ page }) => {
  await page.goto('/')
  const load = page.getByLabel('Load weight')
  await load.click()
  await page.keyboard.type('20000')
  await expect(load).toHaveValue('20000')
  await load.press('Tab')
  await expect(load).toHaveValue('20,000')
})

test('a phone opens on the form and loads the map only for a trip', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone')
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Compare routes' })).toBeVisible()
  await expect(page.locator('.map')).toHaveCount(0)
  await page.locator('.examples button').first().click()
  await expect(sign(page)).toBeVisible()
  await expect(page.locator('.map canvas').first()).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBe(0)
})

test('the suggested trips use live weather, never the simulation', async ({ page }) => {
  await page.goto('/')
  const suggestions = page.locator('.examples button')
  await expect(suggestions).toHaveCount(4)
  await suggestions.first().click()
  await expect(sign(page)).toBeVisible()
  await expect(page.getByText(/^Weather: (Open-Meteo|US National Weather Service)\./)).toBeVisible()
  await expect(page.getByText('Simulated storm, not a forecast')).toHaveCount(0)
})

test('a preview drives the route with directions, limits and the weather ahead', async ({
  page,
}) => {
  await runStorm(page)
  await page.getByRole('button', { name: 'Preview drive' }).click()
  await expect(page.locator('.drive-sign')).toContainText(/\d\s(ft|mi)/)
  await expect(page.locator('.drive-weather')).toContainText(/(High|Severe|No Travel|Moderate)/)
  await expect(page.locator('.speed-limit')).toBeVisible()
  await page.getByRole('button', { name: 'Switch to the 3D map' }).click()
  await expect(page.getByRole('button', { name: 'Switch to the flat map' })).toBeVisible()
  await page.getByRole('button', { name: 'End' }).click()
  await expect(sign(page)).toBeVisible()
})

test.describe('with a truck on I-45', () => {
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 32.4, longitude: -96.664 } })

  test('starting follows the GPS, and leaving the route is noticed', async ({ page, context }) => {
    await page.goto('/')
    await choose(page, 'From', 'Dallas', /Dallas.*Texas/)
    await choose(page, 'To', 'Houston', /Houston.*Texas/)
    await page.getByRole('button', { name: 'Compare routes' }).click()
    await expect(sign(page)).toBeVisible()
    const fastest = routes(page).getByRole('button').filter({ hasText: 'Fastest' })
    await fastest.click()
    const start = page.getByRole('button', { name: /^Start route/ })
    test.skip(!(await start.isVisible()), 'real No Travel weather on I-45 today')
    await start.click()

    await expect(page.locator('.drive-sign')).toContainText(/\d\s(ft|mi)/)
    await expect(page.getByText('Preview.')).toHaveCount(0)
    await context.setGeolocation({ latitude: 32.4, longitude: -96.2 })
    await expect(page.locator('.drive-sign')).toContainText('off route')
    await expect(page.getByRole('button', { name: 'New route from here' })).toBeVisible()
  })
})

test('satellite and live radar can be switched on', async ({ page }) => {
  await runStorm(page)
  await page.getByRole('button', { name: 'Map layers' }).click()
  const imagery = page.waitForResponse((response) => response.url().includes('USGSImageryOnly'))
  await page.getByText('Satellite').click()
  expect((await imagery).ok()).toBe(true)
  const radar = page.waitForResponse((response) => response.url().includes('nexrad'))
  await page.getByRole('switch', { name: /Live radar/ }).check()
  expect((await radar).ok()).toBe(true)
})

test('a planned trip opens and drives with no connection', async ({ page, context }) => {
  await page.goto('/')
  const isBuilt = await page.evaluate(async () =>
    (await fetch('/sw.js')).headers.get('content-type'),
  )
  test.skip(!isBuilt?.includes('javascript'), 'the service worker is part of the built app')
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await runStorm(page)

  await context.setOffline(true)
  await page.reload()
  await expect(sign(page)).toBeVisible()
  await expect(page.getByText('No connection.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Preview drive' }).click()
  await expect(page.locator('.drive-sign')).toContainText(/\d\s(ft|mi)/)
})

test('an official alert links to a page people can read', async ({ page }) => {
  await page.goto('/')
  await page.locator('.examples button').first().click()
  await expect(sign(page)).toBeVisible()
  const alerts = page.locator('.alerts a')
  test.skip((await alerts.count()) === 0, 'no alerts on this trip today')
  await expect(alerts.first()).toHaveAttribute('href', /^https:\/\/forecast\.weather\.gov\//)
})

test('the results fit beside a scrollbar', async ({ page }) => {
  test.skip(test.info().project.name === 'phone', 'phone scrollbars take no room')
  await runStorm(page)
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>('.panel')!
    panel.style.width = `${panel.clientWidth - 16}px`
    return panel.scrollWidth - panel.clientWidth
  })
  expect(overflow).toBe(0)
})

test.describe('without the stored copy', () => {
  test.use({ serviceWorkers: 'block' })

  test('results still work when the map cannot load', async ({ page }) => {
    await page.route(/TripMap.*\.(js|tsx)/, (route) => route.abort())
    await runStorm(page)
    await expect(page.getByText('The map did not load.')).toBeVisible()
    await expect(routes(page).getByRole('listitem')).toHaveCount(3)
  })
})

test.describe('at a known place', () => {
  test.use({
    permissions: ['geolocation'],
    geolocation: { latitude: 39.7392, longitude: -104.9849 },
  })

  test('a trip can start here and end at a pin on the map', async ({ page }) => {
    await page.goto('/')
    const [from, to] = ['From', 'To'].map((name) => page.getByRole('combobox', { name }))
    await from.click()
    await page.getByRole('button', { name: 'Use my location' }).click()
    await expect(from).toHaveValue(/Denver/)

    await choose(page, 'To', 'Cheyenne', /Cheyenne.*Wyoming/)
    await to.click()
    await page.getByRole('button', { name: 'Adjust on the map' }).click()
    await expect(page.getByRole('dialog')).toContainText(/Wyoming/)
    await page.getByRole('button', { name: 'Set destination here' }).click()
    await expect(to).toHaveValue(/Wyoming/)
    await page.getByRole('button', { name: 'Compare routes' }).click()
    await expect(sign(page)).toBeVisible()
  })
})
