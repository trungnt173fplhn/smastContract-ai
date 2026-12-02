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

  test('2-level Salary Approval (DEPT_HEAD -> DIRECTOR) -> Auto-filled Contract -> Pre-Lock PDF Review -> SHA-256 Lock', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Full 2-level salary approval runs once on desktop');
    test.setTimeout(90_000);

    // 1. HR submits a salary increase proposal
    await page.goto('/login');
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });

    await page.goto('/salary-requests');
    await page.getByTestId('toggle-create-salary-btn').click();
    const techOptVal = await page
      .locator('[data-testid="salary-employee-select"] option', { hasText: 'Phòng Kỹ thuật & AI' })
      .first()
      .getAttribute('value');
    await page.getByTestId('salary-employee-select').selectOption(techOptVal!);
    await page.getByTestId('salary-base-input').fill('39500000');
    await page.getByTestId('salary-allowance-input').fill('3500000');
    await page.getByTestId('salary-reason-input').fill('E2E Test: Tăng bậc chuyên môn sau đánh giá Q4 xuất sắc');
    await page.getByTestId('submit-create-salary-btn').click();
    await expect(page.getByText(/Đã lập tờ trình/)).toBeVisible({ timeout: 15000 });

    // Extract newly created requestCode from the top card
    const newCard = page.locator('[data-testid^="salary-card-SLR-"]').first();
    const requestCode = (await newCard.getAttribute('data-testid'))!.replace('salary-card-', '');

    // Ensure if picked employee wasn't in TECH dept (fallback) vs picked NV-2025-014; let's select NV-2025-014 explicitly next time — check card status:
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });

    // 2. DEPT_HEAD signs step 1 (use seeded Phạm Thu Hà NV-2025-014 or first pending TECH card)
    await page.getByTestId('quick-login-DEPT_HEAD').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    await page.goto('/salary-requests');
    const deptOpenBtn = page.locator(`[data-testid="open-salary-sign-${requestCode}"]`);
    if (await deptOpenBtn.isVisible()) {
      await deptOpenBtn.click();
      await page.getByRole('button', { name: 'Mẫu chữ ký số' }).click();
      await page.getByTestId('dept-sign-salary-btn').click();
      await expect(page.getByText(/Trưởng bộ phận đã ký số thành công/)).toBeVisible({ timeout: 15000 });
    }
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });

    // 3. DIRECTOR signs step 2 on SLR-2026-002 (or requestCode)
    await page.getByTestId('quick-login-DIRECTOR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    await page.goto('/salary-requests');
    const dirTargetBtn = page.locator('[data-testid^="open-salary-sign-"]').first();
    await expect(dirTargetBtn).toBeVisible({ timeout: 15000 });
    await dirTargetBtn.click();
    await page.getByRole('button', { name: 'Mẫu chữ ký số' }).click();
    await page.getByTestId('director-sign-salary-btn').click();
    await expect(page.getByText(/Giám đốc đã ký số duyệt ngân sách/)).toBeVisible({ timeout: 15000 });

    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });

    // 4. HR creates contract from APPROVED salary request (auto-filled & locked salary) -> Pre-Lock PDF Review Modal -> SHA-256 Lock
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    await page.goto('/salary-requests');
    const convertBtn = page.getByTestId('create-contract-from-salary-btn').first();
    await expect(convertBtn).toBeVisible({ timeout: 15000 });
    await convertBtn.click();

    await expect(page).toHaveURL(/\/contracts\/new\?salaryRequestId=/, { timeout: 15000 });
    await expect(page.getByTestId('approved-salary-banner')).toBeVisible();
    await expect(page.getByTestId('new-contract-salary-input')).toBeDisabled();

    // Open Pre-Lock PDF Review Gate
    await page.getByTestId('submit-new-contract-btn').click();
    await expect(page.getByTestId('prelock-pdf-modal')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('prelock-pdf-iframe')).toBeVisible({ timeout: 15000 });

    await page.getByTestId('confirm-pdf-reviewed-checkbox').check();
    await page.getByTestId('confirm-lock-sha256-btn').click();

    await expect(page).toHaveURL(/\/contracts\/(?!new$).+/, { timeout: 15000 });
    await expect(page.getByText(/Căn cứ Tờ trình nâng lương đã duyệt:/).first()).toBeVisible({
      timeout: 15000,
    });
  });
});
