import { expect, test } from '@playwright/test';

test.describe('Smart Contract AI — Auth, Multi-screen & Full Workflows', () => {
  test('redirects unauthenticated users to /login and renders login cleanly without overflow', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText('Đăng nhập hệ thống')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });

  test('rejects invalid password and renders authenticated pages cleanly across viewports', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByTestId('login-email-input').fill('hr@smartcontract.ai');
    await page.getByTestId('login-password-input').fill('WrongPassword');
    await page.getByTestId('login-submit-btn').click();
    await expect(page.getByTestId('login-error')).toBeVisible();

    // Quick login as HR via real password auth
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    await expect(
      page.getByRole('heading', { name: 'Trung tâm Điều hành Nhân sự & Hợp đồng' }),
    ).toBeVisible();

    for (const route of ['/', '/signatures', '/templates', '/policy-radar']) {
      await page.goto(route);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow on ${route}`).toBe(false);
    }
  });

  test('full login -> onboarding -> HR renewal edit v2 -> signing history -> Director e-sign -> Policy Radar -> Audit', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'State-mutating E2E runs once on desktop');

    // 1. Login as EMPLOYEE and submit onboarding profile
    await page.goto('/login');
    await page.getByTestId('quick-login-EMPLOYEE').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });

    await page.goto('/employees?tab=onboarding');
    const uniqueEmail = `newstaff.${Date.now()}@smartcontract.ai`;
    await page.getByPlaceholder('Ví dụ: Trần Minh Khoa').fill('Lê Hoàng Phúc');
    await page.getByPlaceholder('minhkhoa@smartcontract.ai').fill(uniqueEmail);
    await page.getByPlaceholder('0909 123 456').fill('0909888777');
    await page.getByPlaceholder('Frontend Developer').fill('Smart Contract QA');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await page.getByPlaceholder('079099001234').fill('079099008899');
    await page.getByPlaceholder('1029384756').fill('102938475699');
    await page.getByPlaceholder('Quận 1, TP. Hồ Chí Minh').fill('Quận 1, TP. Hồ Chí Minh');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();

    await page.getByTestId('submit-onboarding-btn').click();
    await expect(page.getByText('Lê Hoàng Phúc')).toBeVisible({ timeout: 15000 });

    // 2. Logout and login as HR
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    await expect(page.getByTestId('hr-new-employee-alert')).toBeVisible();

    // 3. Check Notification Bell contains Policy Radar original sourceUrl link
    await page.getByTestId('notification-bell').click();
    await expect(page.getByText('Xem nguồn gốc đối chiếu').first()).toBeVisible();
    await page.getByTestId('notification-bell').click();

    // 4. Verify Templates page has Labor & Salary Increase templates
    await page.goto('/templates');
    await expect(page.getByText('TPL-FIXED-12M')).toBeVisible();
    await expect(page.getByText('TPL-SALARY-INCREASE')).toBeVisible();

    // 5. Verify Signing History preserves old v1 & v2 and verifies SHA-256
    await page.goto('/signatures');
    await expect(page.getByTestId('signature-card-HDLD-2024-003-v1').first()).toBeVisible();
    await expect(page.getByTestId('signature-card-HDLD-2024-003-v2').first()).toBeVisible();

    // 6. HR Renewal with Edit on urgent 3-day contract (HDLD-2025-008) -> creates v2 while preserving v1
    await page.goto('/contracts');
    await expect(page.getByRole('button', { name: 'Hợp đồng Tăng lương' })).toBeVisible();
    await page.getByRole('link', { name: /HDLD-2025-008/ }).first().click();
    await expect(page).toHaveURL(/\/contracts\/.+/);
    await page.getByTestId('open-renewal-editor-btn').click();
    await page.getByTestId('renew-salary-input').fill('38000000');
    await page.getByTestId('confirm-renew-submit-btn').click();

    await expect(page.getByText('v2').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Thay đổi HR đã chỉnh sửa so với phiên bản trước:')).toBeVisible();
    const renewedUrl = page.url();

    // 7. Logout HR and login as DIRECTOR to e-sign renewed v2
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    await page.getByTestId('quick-login-DIRECTOR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });

    await page.goto(renewedUrl);
    await page.getByRole('button', { name: 'Mẫu chữ ký số' }).click();
    await page.getByTestId('director-sign-btn').click();
    await expect(page.getByText('Đã thực hiện Ký số điện tử & lưu chứng từ SHA-256!')).toBeVisible();

    // 8. Verify Audit integrity
    await page.goto('/audit');
    await expect(page.getByText(/Chuỗi Hash-Chain Hợp lệ/)).toBeVisible();
  });
});
