import { expect, test, type Page } from '@playwright/test';

// One selection across the Property Twin map, the 3D digital twin, the info panel and the
// twin's model level, in Property, Products and Simulation (FIX 2026-12-29).
// Screenshots go to test-results/twin-selection/ unless TWIN_SHOTS is set.
const SHOTS = process.env.TWIN_SHOTS || 'test-results/twin-selection';

type Win = Window & { __tcItemScreen?: (id: string) => { x: number; y: number } | null };

const info = (page: Page) => page.getByTestId('twin-selected-info');

async function openTwin(page: Page) {
  await page.goto('/layout');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 60_000 });
  await expect(info(page)).toBeVisible({ timeout: 60_000 });
}

async function mapItemIds(page: Page): Promise<string[]> {
  return page.locator('[data-testid^="map-item-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('map-item-'.length)));
}

test.describe('twin selection sync', () => {
  test.setTimeout(180_000);

  for (const mode of ['Property', 'Products', 'Simulation'] as const) {
    test(`map tap selects in the twin, info panel and model level (${mode})`, async ({ page }) => {
      await openTwin(page);
      await page.getByRole('button', { name: mode, exact: true }).click();
      const ids = await mapItemIds(page);
      // A product that is not the coop, then the coop.
      const roost = ids.find((id) => /roost|rover|watchtower|tower/i.test(id)) ?? ids[1];
      await page.screenshot({ path: `${SHOTS}/${mode.toLowerCase()}_before.png` });
      await page.getByTestId(`map-item-${roost}`).dispatchEvent('pointerdown');
      await page.getByTestId(`map-item-${roost}`).dispatchEvent('pointerup');
      await expect(page.getByTestId(`map-item-${roost}`)).toHaveAttribute('data-selected', 'true');
      await expect(info(page)).toHaveAttribute('data-item-id', roost);
      await expect(info(page)).not.toHaveAttribute('data-level', 'coop-model');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${SHOTS}/${mode.toLowerCase()}_after_map_tap.png` });
    });
  }

  test('twin tap selects on the map and in the info panel (reverse)', async ({ page }) => {
    await openTwin(page);
    await page.getByRole('button', { name: 'Products', exact: true }).click();
    const ids = await mapItemIds(page);
    const coop = ids.find((id) => /coop|tender|ct_/i.test(id)) ?? ids[0];
    const other = ids.find((id) => id !== coop)!;
    await page.getByTestId(`map-item-${other}`).dispatchEvent('pointerdown');
    await page.getByTestId(`map-item-${other}`).dispatchEvent('pointerup');
    await expect(info(page)).toHaveAttribute('data-item-id', other);
    await page.waitForTimeout(1500);
    const pt = await page.evaluate((id) => (window as Win).__tcItemScreen?.(id) ?? null, coop);
    expect(pt).not.toBeNull();
    await page.mouse.click(pt!.x, pt!.y);
    await expect(info(page)).toHaveAttribute('data-item-id', coop);
    await expect(info(page)).toHaveAttribute('data-level', 'coop-model');
    await expect(page.getByTestId(`map-item-${coop}`)).toHaveAttribute('data-selected', 'true');
    await page.screenshot({ path: `${SHOTS}/reverse_after_twin_tap.png` });
  });
});
