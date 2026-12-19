import { test, expect } from '@playwright/test';

test.describe('EnterpriseX ERP Auth & Navigation', () => {
  test('displays sign-in page with demo accounts', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Sign in to your workspace/i })).toBeVisible();
    await page.getByRole('button', { name: /Super Admin/i }).click();
    await expect(page.getByLabel(/Work Email/i)).toHaveValue('admin@enterprisex.com');
  });
});
