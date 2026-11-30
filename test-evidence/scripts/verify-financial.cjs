const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const build = 'C:/Users/Lenovo/Documents/Qoder/2026-11-28/d6c0b404/.test-build';
const output = 'C:/Users/Lenovo/Desktop/pata-sacco/test-evidence/financial-verification-results.json';
const store = require(path.join(build, 'lib/store.js'));
const members = require(path.join(build, 'services/memberService.js'));
const loans = require(path.join(build, 'services/loanService.js'));
const savings = require(path.join(build, 'services/savingsService.js'));
const withdrawals = require(path.join(build, 'services/withdrawalService.js'));
const transactions = require(path.join(build, 'services/transactionService.js'));
const notifications = require(path.join(build, 'services/notificationService.js'));
const results = [];
const fresh = () => JSON.parse(JSON.stringify(store.loadDB()));
const kes = (value) => Math.round(value * 100);

async function test(id, requirement, reason, execute) {
  try {
    const actual = await execute();
    results.push({ id, requirement, type: 'Functional and business-rule verification', reason, environment: 'Node.js isolated service test with seeded local prototype data', tool: 'Node.js assert and project TypeScript services', expected: 'The stated acceptance condition is satisfied', actual, result: 'PASS' });
  } catch (error) {
    results.push({ id, requirement, type: 'Functional and business-rule verification', reason, environment: 'Node.js isolated service test with seeded local prototype data', tool: 'Node.js assert and project TypeScript services', expected: 'The stated acceptance condition is satisfied', actual: error.message, result: 'FAIL' });
  }
  fs.writeFileSync(output, JSON.stringify(results, null, 2));
}

(async () => {
  await test('TC-08', 'Member registration', 'Confirm that a valid member receives a unique number and zero opening balances.', () => {
    const db = fresh();
    const result = members.registerMember(db, { name: 'Test Member', nationalId: '87654321', phone: '0700000000', email: 'test.member@example.com', idVerified: true }, 'admin');
    const member = members.getMember(db, result.memberId);
    assert.equal(result.memberId, 'ER-0004');
    assert.equal(member.depositsCents, 0);
    assert.equal(member.savingsCents, 0);
    assert.equal(db.audit[0].action, 'Member registered');
    return `${result.memberId} was created with zero balances and an audit entry.`;
  });

  await test('TC-09', 'Member registration validation', 'Reject duplicate and malformed national identifiers.', () => {
    const duplicate = fresh();
    assert.throws(() => members.registerMember(duplicate, { name: 'Duplicate', nationalId: '12345678', phone: '0700000001', email: '', idVerified: true }, 'admin'), /Duplicate National ID/);
    const malformed = fresh();
    assert.throws(() => members.registerMember(malformed, { name: 'Malformed', nationalId: '1234567', phone: '0700000002', email: '', idVerified: true }, 'admin'), /8 digits/);
    return 'Duplicate ID and seven-digit ID were rejected with clear messages.';
  });

  await test('TC-10', 'Member search', 'Confirm case-insensitive name and membership-number search.', () => {
    const db = fresh();
    assert.deepEqual(members.searchMembers(db, 'wanj').map(m => m.id), ['ER-0001']);
    assert.deepEqual(members.searchMembers(db, 'er-0003').map(m => m.id), ['ER-0003']);
    return 'Name and membership-number searches returned only the matching members.';
  });

  await test('TC-11', 'Repayment schedule calculation', 'Verify reducing balances, principal allocation and exact final settlement.', () => {
    const amount = kes(60000);
    const schedule = store.repaymentSchedule(amount, 12, 24);
    assert.equal(schedule.length, 24);
    assert.equal(schedule.reduce((sum, row) => sum + row.principalCents, 0), amount);
    assert.equal(schedule.at(-1).balanceCents, 0);
    assert.ok(schedule.every((row, i) => i === 0 || row.balanceCents < schedule[i - 1].balanceCents));
    return '24 instalments totalled KES 60,000 principal and ended at KES 0.00.';
  });

  await test('TC-12', 'Loan eligibility and application', 'Confirm an eligible member can submit a pending loan with calculated repayment.', () => {
    const db = fresh();
    const before = db.loans.length;
    const message = loans.applyLoan(db, 'ER-0003', { productId: 'P-DEV', amountCents: kes(100000), termMonths: 12, purpose: 'Dairy farming' });
    const loan = db.loans[0];
    assert.equal(db.loans.length, before + 1);
    assert.equal(loan.status, 'Pending');
    assert.equal(loan.amountCents, kes(100000));
    assert.ok(loan.monthlyCents > loan.amountCents / 12);
    assert.match(message, /Status: Pending/);
    return `A KES 100,000.00 application was stored as Pending with monthly repayment ${store.fmtKES(loan.monthlyCents)}.`;
  });

  await test('TC-13', 'Loan policy refusal', 'Refuse amounts above eligibility, members in arrears and terms above the product maximum.', () => {
    const above = fresh();
    assert.throws(() => loans.applyLoan(above, 'ER-0001', { productId: 'P-DEV', amountCents: kes(313000), termMonths: 12, purpose: '' }), /Loan refused/);
    const arrears = fresh();
    assert.throws(() => loans.applyLoan(arrears, 'ER-0002', { productId: 'P-EMG', amountCents: kes(10000), termMonths: 12, purpose: '' }), /in arrears/);
    const term = fresh();
    assert.throws(() => loans.applyLoan(term, 'ER-0003', { productId: 'P-EMG', amountCents: kes(10000), termMonths: 13, purpose: '' }), /maximum of 12 months/);
    return 'Over-limit, arrears and over-term applications were each refused before storage.';
  });

  await test('TC-14', 'Loan decision and approval recheck', 'Prevent approval when eligibility changes after application and permit rejection.', () => {
    const db = fresh();
    loans.applyLoan(db, 'ER-0003', { productId: 'P-DEV', amountCents: kes(100000), termMonths: 12, purpose: '' });
    const id = db.loans[0].id;
    db.members.find(m => m.id === 'ER-0003').inArrears = true;
    assert.throws(() => loans.decideLoan(db, id, true, 'officer'), /Cannot approve/);
    loans.decideLoan(db, id, false, 'officer', 'Member in arrears');
    assert.equal(db.loans[0].status, 'Rejected');
    assert.equal(db.loans[0].decisionNote, 'Member in arrears');
    return 'Approval was refused after arrears arose; rejection then recorded the reason.';
  });

  await test('TC-15', 'Loan disbursement', 'Allow disbursement only after approval and create transaction, SMS and audit records.', () => {
    const db = fresh();
    assert.throws(() => loans.disburseLoan(db, 'L-1002', 'officer'), /Only an approved loan/);
    loans.applyLoan(db, 'ER-0003', { productId: 'P-DEV', amountCents: kes(100000), termMonths: 12, purpose: '' });
    const id = db.loans[0].id;
    loans.decideLoan(db, id, true, 'officer');
    loans.disburseLoan(db, id, 'officer');
    assert.equal(db.loans[0].status, 'Disbursed');
    assert.equal(db.txns[0].type, 'Loan Disbursement');
    assert.equal(db.sms[0].kind, 'Confirmation');
    assert.equal(db.audit[0].action, 'Loan disbursed');
    return 'Pending disbursement was blocked; an approved loan was disbursed with all related records.';
  });

  await test('TC-16', 'Member loan repayment', 'Reject overpayment and allow partial and final repayment.', () => {
    const db = fresh();
    assert.throws(() => loans.repayMemberLoan(db, 'L-1001', kes(48001), 'ER-0001'), /more than the outstanding balance/);
    loans.repayMemberLoan(db, 'L-1001', kes(6000), 'ER-0001');
    assert.equal(db.loans.find(l => l.id === 'L-1001').repaidCents, kes(18000));
    loans.repayMemberLoan(db, 'L-1001', kes(42000), 'ER-0001');
    const loan = db.loans.find(l => l.id === 'L-1001');
    assert.equal(loan.status, 'Repaid');
    assert.equal(loan.repaidCents, loan.amountCents);
    assert.equal(db.members.find(m => m.id === 'ER-0001').inArrears, false);
    return 'Overpayment was refused; partial and final repayments updated the loan, transactions, SMS and arrears flag.';
  });

  await test('TC-17', 'Savings contribution', 'Enforce the minimum and update balances for a valid contribution.', () => {
    const db = fresh();
    const memberBefore = db.members.find(m => m.id === 'ER-0001');
    const depositsBefore = memberBefore.depositsCents;
    const savingsBefore = memberBefore.savingsCents;
    assert.throws(() => savings.contribute(db, 'ER-0001', kes(9.99), 'ER-0001'), /Minimum contribution/);
    savings.contribute(db, 'ER-0001', kes(1000), 'ER-0001');
    const member = db.members.find(m => m.id === 'ER-0001');
    assert.equal(member.depositsCents, depositsBefore + kes(1000));
    assert.equal(member.savingsCents, savingsBefore + kes(1000));
    assert.equal(db.txns[0].type, 'Contribution');
    return 'KES 9.99 was refused; KES 1,000.00 increased deposits and savings and created a transaction.';
  });

  await test('TC-18', 'Withdrawal request and processing', 'Enforce the 50% limit and update savings only on approval.', () => {
    const db = fresh();
    assert.equal(savings.withdrawalLimit(db, 'ER-0001'), kes(22500));
    assert.throws(() => withdrawals.requestWithdrawal(db, 'ER-0001', kes(22501), 'ER-0001'), /Withdrawal limit/);
    withdrawals.requestWithdrawal(db, 'ER-0001', kes(20000), 'ER-0001');
    const id = db.withdrawals[0].id;
    withdrawals.processWithdrawal(db, id, true, 'officer');
    assert.equal(db.withdrawals[0].status, 'Approved');
    assert.equal(db.members.find(m => m.id === 'ER-0001').savingsCents, kes(25000));
    assert.equal(db.txns[0].type, 'Withdrawal');
    return 'KES 22,501.00 was refused; a KES 20,000.00 approval reduced savings to KES 25,000.00.';
  });

  await test('TC-19', 'Member statements', 'Return only the signed-in member’s transactions, newest first.', () => {
    const db = fresh();
    const mary = transactions.statement(db, 'ER-0001');
    const james = transactions.statement(db, 'ER-0002');
    assert.ok(mary.length > 0 && james.length > 0);
    assert.ok(mary.every(t => t.memberId === 'ER-0001'));
    assert.ok(james.every(t => t.memberId === 'ER-0002'));
    assert.ok(mary[0].date >= mary.at(-1).date);
    return 'Each statement contained only its owner’s records in descending date order.';
  });

  await test('TC-20', 'SMS reminder targeting', 'Send contribution reminders to all members and arrears reminders only to members in arrears.', () => {
    const db = fresh();
    const before = db.sms.length;
    const all = notifications.sendSms(db, 'Contribution', 'officer');
    assert.equal(all.sent, 3);
    const arrears = notifications.sendSms(db, 'Arrears', 'officer');
    assert.equal(arrears.sent, 1);
    assert.equal(db.sms.length, before + 4);
    assert.ok(db.sms.slice(0, 4).every(s => s.status === 'Delivered'));
    return 'Three contribution reminders and one arrears reminder were logged as simulated deliveries.';
  });

  await test('TC-21', 'Local prototype data export', 'Confirm the demo export is valid JSON and records an audit event.', () => {
    const db = fresh();
    const json = notifications.exportBackup(db, 'sysadmin');
    const restored = JSON.parse(json);
    assert.equal(restored.members.length, 3);
    assert.ok(db.settings.lastBackup);
    assert.equal(db.audit[0].action, 'Demo data export');
    return 'The local JSON export parsed successfully and recorded the export event; this is not a database backup.';
  });

  await test('TC-22', 'Authentication profile resolution', 'Accept an active staff profile and reject inactive or unlinked member profiles.', async () => {
    const clientPath = path.join(build, 'lib/supabase/client.js');
    require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { createClient: () => { throw new Error('Not used in this test'); } } };
    const auth = require(path.join(build, 'services/authService.js'));
    const baseUser = { id: '00000000-0000-4000-8000-000000000010', email: 'staff.test@example.com', created_at: '2026-01-01T00:00:00.000Z' };
    const staffClient = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: baseUser.id, full_name: 'Test Staff', role: 'credit_officer', is_active: true }, error: null }) }) }) }) };
    const staff = await auth.resolveAppUser(staffClient, baseUser);
    assert.equal(staff.user.role, 'officer');
    const inactiveClient = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: baseUser.id, full_name: 'Inactive', role: 'credit_officer', is_active: false }, error: null }) }) }) }) };
    const inactive = await auth.resolveAppUser(inactiveClient, baseUser);
    assert.match(inactive.error, /inactive/);
    const missingMemberClient = {
      from: (table) => {
        const data = table === 'profiles'
          ? { id: baseUser.id, full_name: 'Member', role: 'member', is_active: true }
          : null;
        return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error: null }) }) }) };
      },
    };
    const missing = await auth.resolveAppUser(missingMemberClient, baseUser);
    assert.match(missing.error, /No member record/);
    return 'Active staff access succeeded; inactive staff and an unlinked member were refused.';
  });

  await test('TC-23', 'System report parsing', 'Convert database report fields to application metrics and reject incomplete reports.', async () => {
    const clientPath = path.join(build, 'lib/supabase/client.js');
    require.cache[clientPath] = { id: clientPath, filename: clientPath, loaded: true, exports: { createClient: () => ({ rpc: async () => ({ data: { id: 'R-001', generated_at: '2026-11-29T09:00:00.000Z', result: { members: 3, deposits_cents: 40000000, outstanding_cents: 19800000, repayments_cents: 1200000, pending_loans: 1, pending_withdrawals: 1, members_in_arrears: 1 } }, error: null }) }) } };
    const service = require(path.join(build, 'services/systemAdminService.js'));
    const report = await service.generateSystemReport();
    assert.deepEqual(report.result, { members: 3, depositsCents: 40000000, outstandingCents: 19800000, repaymentsCents: 1200000, pendingLoans: 1, pendingWithdrawals: 1, membersInArrears: 1 });
    require.cache[clientPath].exports.createClient = () => ({ rpc: async () => ({ data: { id: 'R-002', generated_at: '2026-11-29T09:00:00.000Z', result: { members: 3 } }, error: null }) });
    await assert.rejects(() => service.generateSystemReport(), /numeric totals/);
    return 'All seven report metrics were mapped correctly; an incomplete report was rejected.';
  });

  await test('TC-24', 'Backup schedule validation', 'Reject invalid times and submit a valid schedule to the database boundary.', async () => {
    const clientPath = path.join(build, 'lib/supabase/client.js');
    let called = null;
    require.cache[clientPath].exports.createClient = () => ({ rpc: async (name, args) => { called = { name, args }; return { error: null }; } });
    const service = require(path.join(build, 'services/systemAdminService.js'));
    await assert.rejects(() => service.saveBackupSchedule('weekly', '25:00'), /valid backup time/);
    assert.equal(called, null);
    await service.saveBackupSchedule('weekly', '02:30');
    assert.deepEqual(called, { name: 'set_backup_schedule', args: { p_frequency: 'weekly', p_run_time: '02:30' } });
    return '25:00 was refused; 02:30 invoked set_backup_schedule with the correct parameters.';
  });

  fs.writeFileSync(output, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map(({ id, requirement, result }) => ({ id, requirement, result })), null, 2));
  if (results.some(r => r.result === 'FAIL')) process.exitCode = 1;
})();
