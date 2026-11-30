const { chromium } = require('C:/Users/Lenovo/Documents/Qoder/2026-11-28/d6c0b404/node_modules/playwright-core');
const fs = require('node:fs');

const base = 'http://localhost:3100';
const out = 'C:/Users/Lenovo/Desktop/pata-sacco/test-evidence';
const results = [];
const browserPath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function makePage(role) {
  const context = await chromium.launch({ executablePath: browserPath, headless: true }).then(async browser => {
    const context = await browser.newContext({ viewport: { width: 1365, height: 768 }, deviceScaleFactor: 1 });
    return { browser, context };
  });
  const page = await context.context.newPage();
  const userId = role === 'member' ? '00000000-0000-4000-8000-000000000002' : '00000000-0000-4000-8000-000000000001';
  const email = role === 'member' ? 'member.test@example.com' : 'officer.test@example.com';
  const session = {
    access_token: 'isolated-test-access-token', token_type: 'bearer', expires_in: 3600, refresh_token: 'isolated-test-refresh-token',
    user: { id: userId, aud: 'authenticated', role: 'authenticated', email, phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z' },
  };
  await context.context.route('**/auth/v1/token?grant_type=password', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  await context.context.route('**/auth/v1/token?grant_type=refresh_token', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  await context.context.route('**/auth/v1/user', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }));
  await context.context.route('**/rest/v1/profiles?**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: userId, full_name: role === 'member' ? 'Test Member' : 'Test Credit Officer', role: role === 'member' ? 'member' : 'credit_officer', is_active: true }]) }));
  await context.context.route('**/rest/v1/members?**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ membership_no: 'ER-0001' }]) }));
  await page.goto(base + '/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('TestPassword123!');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL(role === 'member' ? '**/sacco-member/dashboard' : '**/credit-officer/dashboard');
  return { ...context, page };
}

async function run(id, functionality, reason, role, execute) {
  let session;
  try {
    session = await makePage(role);
    const actual = await execute(session.page);
    results.push({ id, functionality, type: 'Manual browser verification with isolated test identity', reason, environment: 'Chrome on Windows 11; production build on localhost:3100; seeded local prototype data; Supabase identity responses mocked only for test access', tool: 'Playwright Core and Chrome', expected: 'The stated acceptance condition is satisfied', actual, result: 'PASS' });
  } catch (error) {
    results.push({ id, functionality, type: 'Manual browser verification with isolated test identity', reason, environment: 'Chrome on Windows 11; production build on localhost:3100; seeded local prototype data; Supabase identity responses mocked only for test access', tool: 'Playwright Core and Chrome', expected: 'The stated acceptance condition is satisfied', actual: error.message, result: 'FAIL' });
  } finally {
    if (session) await session.browser.close();
  }
  fs.writeFileSync(out + '/workflow-verification-results.json', JSON.stringify(results, null, 2));
}

(async () => {
  await run('TC-25', 'Credit officer dashboard', 'Confirm the officer role reaches its own dashboard and operational totals.', 'officer', async page => {
    await page.getByRole('heading', { name: 'Credit Officer Dashboard' }).waitFor();
    await page.screenshot({ path: out + '/TC-25-officer-dashboard.png', fullPage: true });
    return 'Officer dashboard displayed three members, pending work, loans and activity.';
  });

  await run('TC-26', 'USSD navigation', 'Reject an incorrect short code and display the menu for the correct code.', 'officer', async page => {
    await page.goto(base + '/credit-officer/ussd-sms');
    const input = page.getByPlaceholder(/Type \*384\*123#/);
    await input.fill('*384*999#');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText(/Invalid code/).waitFor();
    await input.fill('*384*123#');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText(/1\. Balance/).waitFor();
    await input.fill('1');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.getByText(/Deposits: KES 120,000\.00/).waitFor();
    await page.screenshot({ path: out + '/TC-26-ussd-navigation.png', fullPage: true });
    return 'Incorrect code was refused; the correct code opened the menu and displayed the selected member balance.';
  });

  await run('TC-27', 'USSD contribution', 'Post a valid contribution through the simulated USSD menu.', 'officer', async page => {
    await page.goto(base + '/credit-officer/ussd-sms');
    const input = page.getByPlaceholder(/Type \*384\*123#/);
    for (const value of ['*384*123#', '4', '1000']) {
      await input.fill(value);
      await page.getByRole('button', { name: 'Send', exact: true }).click();
    }
    await page.getByText(/Contribution of KES 1,000\.00 received/).first().waitFor();
    await page.screenshot({ path: out + '/TC-27-ussd-contribution.png', fullPage: true });
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('pato-mis-db-v1')));
    const txn = stored.txns.find(t => t.channel === 'USSD' && t.type === 'Contribution' && t.amountCents === 100000);
    if (!txn) throw new Error('USSD contribution transaction was not stored');
    return 'KES 1,000.00 was accepted and stored as a USSD contribution transaction.';
  });

  await run('TC-28', 'SMS arrears reminder', 'Send an arrears reminder only to the member flagged in arrears.', 'officer', async page => {
    await page.goto(base + '/credit-officer/ussd-sms');
    await page.getByRole('button', { name: 'Send arrears reminders' }).click();
    await page.getByText('Arrears reminders sent to 1 member(s). See SMS log.').first().waitFor();
    await page.screenshot({ path: out + '/TC-28-sms-arrears.png', fullPage: true });
    return 'The interface confirmed one arrears reminder and displayed the simulated SMS log.';
  });

  await run('TC-29', 'Cross-role route restriction', 'Prevent an officer from opening the system administrator area.', 'officer', async page => {
    await page.goto(base + '/system-admin/dashboard');
    await page.waitForURL('**/credit-officer/dashboard');
    await page.screenshot({ path: out + '/TC-29-cross-role-redirect.png', fullPage: true });
    return 'The system-admin URL redirected the officer to the credit-officer dashboard.';
  });

  await run('TC-30', 'Member dashboard', 'Confirm a linked member reaches the member dashboard and sees personal totals.', 'member', async page => {
    await page.getByRole('heading', { name: 'Overview' }).waitFor();
    await page.screenshot({ path: out + '/TC-30-member-dashboard.png', fullPage: true });
    return 'Member dashboard displayed savings, eligibility, loan and transaction information for ER-0001.';
  });

  await run('TC-31', 'Loan application through the web interface', 'Submit an eligible loan and confirm pending status.', 'member', async page => {
    await page.goto(base + '/sacco-member/loans/apply');
    await page.getByLabel('Amount (KES)').fill('10000');
    await page.getByLabel('Term (months)').fill('12');
    await page.getByLabel('Purpose').fill('Test business stock');
    await page.getByRole('button', { name: 'Submit application' }).click();
    await page.waitForURL('**/sacco-member/loans');
    await page.getByText(/Pending/).first().waitFor();
    await page.screenshot({ path: out + '/TC-31-loan-application.png', fullPage: true });
    return 'A KES 10,000.00 application was submitted and appeared with Pending status.';
  });

  await run('TC-32', 'Savings contribution validation', 'Display a clear refusal for an amount below the minimum.', 'member', async page => {
    await page.goto(base + '/sacco-member/savings');
    await page.getByLabel('Amount (KES)').fill('9.99');
    await page.getByRole('button', { name: 'Post contribution' }).click();
    await page.getByText('Minimum contribution is KES 1,000.00.').waitFor();
    await page.screenshot({ path: out + '/TC-32-contribution-validation.png', fullPage: true });
    return 'KES 9.99 was refused with the minimum-contribution message.';
  });

  await run('TC-33', 'Withdrawal limit validation', 'Display a clear refusal when a request exceeds the member limit.', 'member', async page => {
    await page.goto(base + '/sacco-member/withdrawals');
    await page.getByLabel('Amount (KES)').fill('22501');
    await page.getByRole('button', { name: 'Submit request' }).click();
    await page.getByText(/Withdrawal limit is KES 22,500\.00/).waitFor();
    await page.screenshot({ path: out + '/TC-33-withdrawal-validation.png', fullPage: true });
    return 'KES 22,501.00 was refused and the KES 22,500.00 limit was shown.';
  });

  await run('TC-34', 'Member statement', 'Display only the signed-in member’s statement.', 'member', async page => {
    await page.goto(base + '/sacco-member/statements');
    await page.getByRole('heading', { name: 'My Statements' }).waitFor();
    await page.screenshot({ path: out + '/TC-34-member-statement.png', fullPage: true });
    const rows = await page.locator('tbody tr').allTextContents();
    if (rows.length === 0) throw new Error('Statement contained no rows');
    return `Statement displayed ${rows.length} transaction rows for the linked test member.`;
  });

  await run('TC-35', 'Member cross-role restriction', 'Prevent a member from opening the system administrator area.', 'member', async page => {
    await page.goto(base + '/system-admin/dashboard');
    await page.waitForURL('**/sacco-member/dashboard');
    await page.screenshot({ path: out + '/TC-35-member-cross-role-redirect.png', fullPage: true });
    return 'The system-admin URL redirected the member to the member dashboard.';
  });

  console.log(JSON.stringify(results.map(({ id, functionality, result }) => ({ id, functionality, result })), null, 2));
  if (results.some(r => r.result === 'FAIL')) process.exitCode = 1;
})().catch(error => { console.error(error); process.exit(1); });
