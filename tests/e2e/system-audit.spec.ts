import { expect, test, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:3000';
const DEMO_PASSWORD = 'SmartContract@2026';

async function attachDiagnostics(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.url().startsWith(BASE_URL) && res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return { consoleErrors, pageErrors, serverErrors };
}

/**
 * Computes WCAG 2.1 contrast ratio of an element's text color against its effective background.
 * Uses Canvas 2D so CSS Color 4 formats like oklch(...) resolve natively to sRGB.
 */
async function measureElementContrast(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    function toSrgb(cssColor: string): [number, number, number, number] {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext('2d');
      if (!ctx) return [255, 255, 255, 1];
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      return [data[0], data[1], data[2], data[3] / 255];
    }
    function relLum(rgb: [number, number, number]) {
      const [r, g, b] = rgb.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    const style = window.getComputedStyle(el);
    const fg = toSrgb(style.color);

    let bg: [number, number, number, number] = [255, 255, 255, 1];
    let bgRaw = 'rgb(255, 255, 255)';
    let cur: Element | null = el;
    const layers: Array<[number, number, number, number]> = [];
    while (cur) {
      const raw = window.getComputedStyle(cur).backgroundColor;
      const parsed = toSrgb(raw);
      if (parsed[3] > 0.02) {
        layers.push(parsed);
        if (bgRaw === 'rgb(255, 255, 255)') bgRaw = raw;
        if (parsed[3] >= 0.99) break;
      }
      cur = cur.parentElement;
    }
    const baseIsDark = document.documentElement.classList.contains('dark');
    let acc: [number, number, number] = baseIsDark ? [2, 6, 23] : [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const [r, g, b, a] = layers[i];
      acc = [
        Math.round(r * a + acc[0] * (1 - a)),
        Math.round(g * a + acc[1] * (1 - a)),
        Math.round(b * a + acc[2] * (1 - a)),
      ];
    }
    bg = [acc[0], acc[1], acc[2], 1];

    const l1 = relLum([fg[0], fg[1], fg[2]]);
    const l2 = relLum([bg[0], bg[1], bg[2]]);
    const contrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    return {
      fg: style.color,
      bg: bgRaw,
      fgLum: Number(l1.toFixed(3)),
      bgLum: Number(l2.toFixed(3)),
      contrast: Number(contrast.toFixed(2)),
    };
  });
}

test.describe('Full System Audit — Logic, RBAC, 3 Contract Types & UI/UX Contrast', () => {
  test.use({ colorScheme: 'dark' });

  test('Logic & RBAC API Matrix + 3 Contract Types + Exports + SHA-256 + Audit Integrity', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'API/DB verification runs once on desktop');

    // 1. Unauthenticated requests must return 401
    const anonCtx = await browser.newContext();
    for (const path of [
      '/api/employees',
      '/api/contracts',
      '/api/templates',
      '/api/signatures',
      '/api/salary-requests',
      '/api/policy-radar/sources',
      '/api/audit',
    ]) {
      const res = await anonCtx.request.get(`${BASE_URL}${path}`);
      expect(res.status(), `Expected 401 on unauthenticated GET ${path}`).toBe(401);
    }
    expect(
      (
        await anonCtx.request.post(`${BASE_URL}/api/contracts/import-ai`, {
          data: { rawText: 'Hợp đồng lao động mẫu kiểm tra 401' },
        })
      ).status(),
    ).toBe(401);
    await anonCtx.close();

    // 2. EMPLOYEE RBAC restrictions
    const empCtx = await browser.newContext();
    const empLogin = await empCtx.request.post(`${BASE_URL}/api/auth/login`, {
      data: { email: 'thuha@smartcontract.ai', password: DEMO_PASSWORD },
    });
    expect(empLogin.status()).toBe(200);
    expect((await empCtx.request.get(`${BASE_URL}/api/audit`)).status()).toBe(403);
    expect((await empCtx.request.get(`${BASE_URL}/api/employees/export`)).status()).toBe(403);
    expect(
      (
        await empCtx.request.post(`${BASE_URL}/api/contracts/import-ai`, {
          data: { rawText: 'Hợp đồng thử việc mẫu kiểm tra RBAC employee 403' },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await empCtx.request.post(`${BASE_URL}/api/templates`, {
          data: {
            code: 'TPL-UNAUTH',
            name: 'Forbidden',
            contractType: 'PROBATION',
            description: 'Should fail',
            defaultBaseSalary: 15000000,
            clauses: [{ id: 'c1', title: 'Test', content: 'Test clause content here' }],
          },
        })
      ).status(),
    ).toBe(403);
    await empCtx.close();

    // 3. DEPT_HEAD PII masking & restrictions
    const dhCtx = await browser.newContext();
    expect(
      (
        await dhCtx.request.post(`${BASE_URL}/api/auth/login`, {
          data: { email: 'tech.lead@smartcontract.ai', password: DEMO_PASSWORD },
        })
      ).status(),
    ).toBe(200);
    const dhEmpRes = await dhCtx.request.get(`${BASE_URL}/api/employees`);
    expect(dhEmpRes.status()).toBe(200);
    const dhEmpData = await dhEmpRes.json();
    expect(dhEmpData.employees.length).toBeGreaterThan(0);
    for (const emp of dhEmpData.employees) {
      expect(emp.piiRestricted).toBe(true);
      if (emp.nationalId) {
        expect(emp.nationalId).toContain('*');
      }
    }
    expect((await dhCtx.request.get(`${BASE_URL}/api/audit`)).status()).toBe(403);
    await dhCtx.close();

    // 4. HR permissions: 3 contract types (PROBATION, FIXED_TERM_12M, SALARY_INCREASE), AI review, Exports, Forbidden e-sign
    const hrCtx = await browser.newContext();
    expect(
      (
        await hrCtx.request.post(`${BASE_URL}/api/auth/login`, {
          data: { email: 'hr@smartcontract.ai', password: DEMO_PASSWORD },
        })
      ).status(),
    ).toBe(200);

    const hrEmpRes = await hrCtx.request.get(`${BASE_URL}/api/employees`);
    const hrEmpJson = await hrEmpRes.json();
    const targetEmp = hrEmpJson.employees.find(
      (e: { piiRestricted: boolean; onboardingStatus?: string }) =>
        !e.piiRestricted && e.onboardingStatus === 'ACTIVE',
    );
    expect(targetEmp).toBeTruthy();

    const tplRes = await hrCtx.request.get(`${BASE_URL}/api/templates`);
    expect(tplRes.status()).toBe(200);
    const tplJson = await tplRes.json();
    const codes = tplJson.templates.map((t: { code: string }) => t.code);
    expect(codes).toContain('TPL-PROBATION');
    expect(codes).toContain('TPL-FIXED-12M');
    expect(codes).toContain('TPL-SALARY-INCREASE');

    const createdIds: string[] = [];
    for (const spec of [
      {
        type: 'PROBATION',
        title: 'Hợp đồng Thử việc QA Automation Audit',
        salary: 18000000,
        endDate: '2027-02-01',
      },
      {
        type: 'FIXED_TERM_12M',
        title: 'Hợp đồng Lao động 12 tháng Audit',
        salary: 26000000,
        endDate: '2027-12-01',
      },
      {
        type: 'SALARY_INCREASE',
        title: 'Phụ lục Tăng lương Q1 Audit',
        salary: 35000000,
        endDate: '2027-12-01',
      },
    ]) {
      const createRes = await hrCtx.request.post(`${BASE_URL}/api/contracts`, {
        data: {
          employeeId: targetEmp.id,
          title: spec.title,
          contractType: spec.type,
          position: targetEmp.position,
          baseSalary: spec.salary,
          allowance: 2000000,
          startDate: '2026-12-02',
          endDate: spec.endDate,
          submitToDirector: spec.type === 'SALARY_INCREASE',
        },
      });
      expect(createRes.status(), `Creating ${spec.type} contract`).toBe(201);
      const created = (await createRes.json()).contract;
      createdIds.push(created.id);

      // AI advisory check
      const aiRes = await hrCtx.request.post(`${BASE_URL}/api/contracts/${created.id}/ai-review`);
      expect(aiRes.status()).toBe(200);
      const aiJson = await aiRes.json();
      expect(aiJson.review.advisoryOnly).toBe(true);
      expect(aiJson.review.overallScore).toBeGreaterThanOrEqual(50);

      // Export DOCX & PDF binary checks
      const docxRes = await hrCtx.request.get(
        `${BASE_URL}/api/contracts/${created.id}/export?format=docx`,
      );
      expect(docxRes.status()).toBe(200);
      const docxBuf = await docxRes.body();
      expect(docxBuf.subarray(0, 2).toString('utf8')).toBe('PK');

      const pdfRes = await hrCtx.request.get(
        `${BASE_URL}/api/contracts/${created.id}/export?format=pdf`,
      );
      expect(pdfRes.status()).toBe(200);
      const pdfBuf = await pdfRes.body();
      expect(pdfBuf.subarray(0, 4).toString('utf8')).toBe('%PDF');
    }

    // Export Employees XLSX check
    const xlsxRes = await hrCtx.request.get(`${BASE_URL}/api/employees/export`);
    expect(xlsxRes.status()).toBe(200);
    const xlsxBuf = await xlsxRes.body();
    expect(xlsxBuf.subarray(0, 2).toString('utf8')).toBe('PK');

    // HR must NOT be allowed to Director-sign the pending SALARY_INCREASE contract
    const salaryIncreaseId = createdIds[2];
    const hrSignAttempt = await hrCtx.request.post(
      `${BASE_URL}/api/contracts/${salaryIncreaseId}/sign`,
      { data: { decision: 'APPROVE_AND_SIGN' } },
    );
    expect(hrSignAttempt.status()).toBe(403);

    // Signature cryptographic verify endpoint
    const sigListRes = await hrCtx.request.get(`${BASE_URL}/api/signatures`);
    expect(sigListRes.status()).toBe(200);
    const sigList = (await sigListRes.json()).records;
    expect(sigList.length).toBeGreaterThan(0);
    const verifyRes = await hrCtx.request.post(
      `${BASE_URL}/api/signatures/${sigList[0].id}/verify`,
    );
    expect(verifyRes.status()).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.valid).toBe(true);
    expect(verifyJson.recordedHash).toBe(verifyJson.recomputedHash);

    await hrCtx.close();

    // 5. DIRECTOR signs pending SALARY_INCREASE & verifies Audit Hash Chain
    const dirCtx = await browser.newContext();
    expect(
      (
        await dirCtx.request.post(`${BASE_URL}/api/auth/login`, {
          data: { email: 'director@smartcontract.ai', password: DEMO_PASSWORD },
        })
      ).status(),
    ).toBe(200);

    const dirSignRes = await dirCtx.request.post(
      `${BASE_URL}/api/contracts/${salaryIncreaseId}/sign`,
      {
        data: {
          decision: 'APPROVE_AND_SIGN',
          signatureImage:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          activateImmediately: true,
        },
      },
    );
    expect(dirSignRes.status()).toBe(200);

    const auditRes = await dirCtx.request.get(`${BASE_URL}/api/audit`);
    expect(auditRes.status()).toBe(200);
    const auditJson = await auditRes.json();
    expect(auditJson.integrity.valid).toBe(true);
    await dirCtx.close();
  });

  test('UI/UX Audit: Contrast under OS Dark Mode, Dark/Light Toggle, Console Cleanliness & 3 Contract Types UI', async ({
    page,
  }, testInfo) => {
    const diag = await attachDiagnostics(page);

    // Login screen check
    await page.goto('/login');
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL(`${BASE_URL}/`, { timeout: 15000 });

    // Light Mode must remain active even when OS prefers dark mode!
    const hasDarkInitially = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    );
    expect(hasDarkInitially).toBe(false);

    // Measure contrast of HR New Employee alert banner in Light Mode (>= 4.5 WCAG AA)
    const hrBannerHeadingContrast = await measureElementContrast(
      page,
      '[data-testid="hr-new-employee-alert"] p',
    );
    expect(
      hrBannerHeadingContrast.contrast,
      `Light mode HR alert contrast too low: ${JSON.stringify(hrBannerHeadingContrast)}`,
    ).toBeGreaterThanOrEqual(4.5);

    // Toggle Dark Mode ON and verify `.dark` class & readable contrast
    await page.getByRole('button', { name: 'Chuyển giao diện sáng tối' }).click();
    const hasDarkAfterToggle = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    );
    expect(hasDarkAfterToggle).toBe(true);

    const darkBannerContrast = await measureElementContrast(
      page,
      '[data-testid="hr-new-employee-alert"] p',
    );
    expect(
      darkBannerContrast.contrast,
      `Dark mode HR alert contrast too low: ${JSON.stringify(darkBannerContrast)}`,
    ).toBeGreaterThanOrEqual(4.5);

    // Toggle back to Light Mode for remaining checks
    await page.getByRole('button', { name: 'Chuyển giao diện sáng tối' }).click();

    // Check 3 Contract Types UI on /contracts & /contracts/new
    await page.goto('/contracts');
    for (const label of [
      'Hợp đồng Thử việc',
      'Hợp đồng Lao động',
      'Hợp đồng Tăng lương',
      'Tất cả loại',
    ]) {
      await page.getByRole('button', { name: label }).click();
    }

    await page.goto('/contracts/new');
    const typeSelect = page.getByTestId('select-contract-type');
    await expect(typeSelect).toBeVisible();
    const templateSelect = page.getByTestId('select-contract-template');
    await expect(templateSelect).toBeVisible();

    const tplOptions = await templateSelect.locator('option').evaluateAll((opts) =>
      opts.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent ?? '' })),
    );
    const probationOpt = tplOptions.find((o) => o.text.includes('TPL-PROBATION'));
    const laborOpt = tplOptions.find((o) => o.text.includes('TPL-FIXED-12M'));
    const salaryOpt = tplOptions.find((o) => o.text.includes('TPL-SALARY-INCREASE'));
    expect(probationOpt && laborOpt && salaryOpt).toBeTruthy();

    await templateSelect.selectOption(probationOpt!.value);
    await expect(typeSelect).toHaveValue('PROBATION');
    await templateSelect.selectOption(laborOpt!.value);
    await expect(typeSelect).toHaveValue('FIXED_TERM_12M');
    await templateSelect.selectOption(salaryOpt!.value);
    await expect(typeSelect).toHaveValue('SALARY_INCREASE');

    // AI Suite 2.0 UI Verification on /contracts/new & /contracts/[id] (desktop state flow)
    if (testInfo.project.name === 'desktop') {
      await page.getByTestId('toggle-ai-import-btn').click();
      await page.getByTestId('ai-import-sample-btn').click();
      await expect(typeSelect).toHaveValue('SALARY_INCREASE', { timeout: 15000 });
      await expect(page.getByText(/Đã điền dữ liệu/)).toBeVisible({ timeout: 15000 });

      // Save as draft to inspect Executive Brief, Smart Redline 1-click & Copilot Chat on /contracts/[id]
      await page.getByRole('button', { name: 'Lưu Bản Nháp' }).click();
      await expect(page).toHaveURL(/\/contracts\/(?!new$).+/, { timeout: 15000 });

      await expect(page.getByTestId('executive-brief-card')).toBeVisible({ timeout: 15000 });
      await page.getByTestId('generate-redline-btn').click();
      const firstApplyBtn = page.locator('[data-testid^="apply-redline-"]').first();
      await expect(firstApplyBtn).toBeVisible({ timeout: 15000 });
      await firstApplyBtn.click();
      await expect(page.getByText('Đã áp dụng vào bản nháp')).toBeVisible({ timeout: 15000 });

      await page.getByTestId('copilot-question-input').fill('Tổng thu nhập và căn cứ đóng BHXH hiện tại?');
      await page.getByTestId('copilot-send-btn').click();
      await expect(page.getByText(/Copilot \(/)).toBeVisible({ timeout: 15000 });
    }

    // Visit every primary route and check overflow + rendering
    const routesToInspect = [
      '/',
      '/employees',
      '/contracts',
      '/contracts/new',
      '/salary-requests',
      '/signatures',
      '/templates',
      '/policy-radar',
      '/audit',
    ];
    const paginatedRoutes = new Set([
      '/employees',
      '/contracts',
      '/salary-requests',
      '/signatures',
      '/templates',
      '/policy-radar',
      '/audit',
    ]);
    for (const route of routesToInspect) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Overflow on ${route} (${testInfo.project.name})`).toBe(false);
      if (paginatedRoutes.has(route)) {
        await expect(
          page.getByTestId('pagination-bar'),
          `Expected pagination footer on ${route}`,
        ).toBeVisible();
      }
    }

    if (testInfo.project.name === 'desktop') {
      await page.goto('/employees');
      await expect(page.locator('aside nav')).not.toContainText('Lịch sử Ký số');
      await page.getByTestId('employee-detail-link-NV-2025-014').click();
      await expect(page).toHaveURL(/\/employees\/.+/, { timeout: 15000 });
      await expect(page.getByTestId('employee-contracts-section')).toBeVisible();
      await page.getByTestId('open-contract-history-HDLD-2025-014-v1').click();
      await expect(page).toHaveURL(/\/contracts\/.+/, { timeout: 15000 });
      await expect(page.getByTestId('contract-signing-history')).toBeVisible();

      await page.goto('/contracts');
      await page.getByTestId('pagination-size-select').selectOption('5');
      await expect(page.getByTestId('pagination-bar')).toContainText('1–5');
      const nextBtn = page.getByTestId('pagination-next-btn');
      if (await nextBtn.isEnabled()) {
        await nextBtn.click();
        await expect(page.getByTestId('pagination-bar')).toContainText('6–');
      }

      await page.goto('/policy-radar');
      await page.getByTestId('tab-policy-sources').click();
      await expect(page.getByTestId('pagination-bar')).toBeVisible();
    }

    expect(diag.pageErrors, `Uncaught page errors: ${diag.pageErrors.join(' | ')}`).toEqual([]);
    expect(diag.consoleErrors, `Console errors: ${diag.consoleErrors.join(' | ')}`).toEqual([]);
    expect(diag.serverErrors, `HTTP 5xx errors: ${diag.serverErrors.join(' | ')}`).toEqual([]);
  });

  test('AI Suite 3.0 — 4-Role AI Coverage (HR, DEPT_HEAD, DIRECTOR, EMPLOYEE) & FinOps', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Multi-role AI workflow runs once on desktop');
    test.setTimeout(120_000);

    // 1. HR: Dashboard Analyst + Policy Blast Radius + Audit FinOps
    await page.goto('/login');
    await page.getByTestId('quick-login-HR').click();
    await expect(page).toHaveURL(`${BASE_URL}/`, { timeout: 15000 });
    await page.getByTestId('dashboard-ai-input').fill('Ước tính quỹ lương và hợp đồng sắp hết hạn?');
    await page.getByTestId('dashboard-ai-submit-btn').click();
    await expect(page.getByTestId('dashboard-ai-answer')).toBeVisible({ timeout: 15000 });

    await page.goto('/policy-radar');
    const firstSweepBtn = page.locator('[data-testid^="sweep-policy-"]').first();
    await expect(firstSweepBtn).toBeVisible();
    await firstSweepBtn.click();
    await expect(page.locator('[data-testid^="blast-result-"]').first()).toBeVisible({
      timeout: 15000,
    });

    await page.goto('/audit');
    await expect(page.getByTestId('ai-finops-panel')).toBeVisible();

    // 2. DEPT_HEAD: Dept-scoped Dashboard Analyst + AI Renewal Assist on HDLD-2025-014
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    await page.getByTestId('quick-login-DEPT_HEAD').click();
    await expect(page).toHaveURL(`${BASE_URL}/`, { timeout: 15000 });
    await page.getByTestId('dashboard-ai-input').fill('Phòng ban tôi có bao nhiêu hợp đồng hiệu lực?');
    await page.getByTestId('dashboard-ai-submit-btn').click();
    await expect(page.getByTestId('dashboard-ai-answer')).toContainText(/Phòng ban/i, {
      timeout: 15000,
    });

    await page.goto('/contracts');
    await page.getByRole('link', { name: /HDLD-2025-014/ }).first().click();
    await expect(page).toHaveURL(/\/contracts\/.+/, { timeout: 15000 });
    await page.getByTestId('dept-ai-assist-btn').click();
    await expect(
      page.getByPlaceholder('Nhập nhận xét KPI, đề xuất mức lương hoặc lý do...'),
    ).not.toHaveValue('', { timeout: 15000 });

    // 3. EMPLOYEE: Dashboard Personal AI + CCCD OCR Sample + Plain Digest
    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
    await page.getByTestId('quick-login-EMPLOYEE').click();
    await expect(page).toHaveURL(`${BASE_URL}/`, { timeout: 15000 });
    await page.getByTestId('dashboard-ai-input').fill('Hợp đồng của tôi còn bao nhiêu ngày?');
    await page.getByTestId('dashboard-ai-submit-btn').click();
    await expect(page.getByTestId('dashboard-ai-answer')).toBeVisible({ timeout: 15000 });

    await page.goto('/employees?tab=onboarding');
    await page.getByTestId('ocr-sample-btn').click();
    await expect(page.getByPlaceholder('Ví dụ: Trần Minh Khoa')).toHaveValue('Lê Hoàng Phúc', {
      timeout: 15000,
    });

    await page.goto('/contracts');
    await page.getByRole('link', { name: /HDLD-/ }).first().click();
    await expect(page.getByTestId('employee-digest-card')).toBeVisible({ timeout: 15000 });
  });
});
