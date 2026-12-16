import { expect, type Page, test } from '@playwright/test'

const sign = (page: Page) => page.getByRole('region', { name: 'Recommendation' })
const routes = (page: Page) => page.getByRole('list', { name: 'Routes, best first' })
const slider = (page: Page) => page.getByRole('slider', { name: 'Hours after departure' })

async function runStorm(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Dallas to Houston' }).click()
  await expect(sign(page)).toBeVisible()
}

test('a typed trip on live weather gives three routes and a recommendation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox', { name: 'From' }).fill('Memphis')
  await page
    .getByRole('option', { name: /Memphis.*Tennessee/ })
    .first()
    .click()
  await page.getByRole('combobox', { name: 'To' }).fill('Nashville')
  await page
    .getByRole('option', { name: /Nashville.*Tennessee/ })
    .first()
    .click()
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
