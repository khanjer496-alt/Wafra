// Exercise the real export controls on disposable demo ledgers only. A fresh
// password per test process keeps the downloaded fixtures encrypted on disk.
import assert from 'node:assert/strict';
import { createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const password = randomBytes(24).toString('hex');
const labels = {
  en: ['Create encrypted backup', 'Encrypt and save', 'Yes, it’s saved'],
  ar: ['إنشاء نسخة احتياطية مشفّرة', 'تشفير وحفظ', 'نعم، حفظته'],
};

// Verify the downloaded version 2 envelope independently of the app. Even
// if both in-app paths share a mistake, the portable backup must still open.
function decrypt(text) {
  const { ciphertext, salt, nonce, ...profile } = JSON.parse(text);
  assert.deepEqual(profile, { app: 'wafra', version: 2, cipher: 'aes-256-gcm', kdf: 'scrypt-32768-8-3' });
  assert.match(salt, /^[a-f0-9]{32}$/);
  assert.match(nonce, /^[a-f0-9]{24}$/);
  const key = scryptSync(password, Buffer.from(salt, 'hex'), 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  const payload = Buffer.from(ciphertext, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'hex'));
  decipher.setAAD(Buffer.from(JSON.stringify({ ...profile, salt, nonce })));
  decipher.setAuthTag(payload.subarray(-16));
  const data = Buffer.concat([decipher.update(payload.subarray(0, -16)), decipher.final()]);
  return JSON.parse(data.toString('utf8'));
}

export async function downloadEncryptedBackup(page, tap, { file, language = 'en' } = {}) {
  const [open, save, kept] = labels[language];
  await tap(page.getByText(open, { exact: true }));
  for (const id of ['backup-password', 'backup-repeat']) {
    const input = page.getByTestId(id);
    assert.equal(await input.getAttribute('type'), 'password');
    await input.fill(password);
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: save, exact: true }).click(),
  ]);
  assert.equal(download.suggestedFilename(), 'wafra-encrypted-backup.json');
  if (file) await download.saveAs(file);
  // The phone never says whether the file was kept, so the sheet asks.
  await page.getByRole('button', { name: kept, exact: true }).click();
  await page.getByTestId('backup-sheet').waitFor({ state: 'hidden' });
  return decrypt(await readFile(file ?? await download.path(), 'utf8'));
}

export async function pickBackup(page, tap, file) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    tap(page.getByText('Restore from a backup', { exact: true })),
  ]);
  await chooser.setFiles(file);
}

export async function previewEncryptedBackup(page, tap, file, original, { checkWrongPassword = false } = {}) {
  await pickBackup(page, tap, file);
  const preview = page.getByTestId('backup-restore-preview');
  const input = page.getByTestId('backup-password');
  const unlock = page.getByRole('button', { name: 'Unlock backup', exact: true });
  if (checkWrongPassword) {
    await input.fill('wrong fixture password');
    await unlock.click();
    await page.getByText(/Check the password and try again/).waitFor();
    assert.equal(await preview.count(), 0);
    assert.equal(await input.inputValue(), '');
  }
  await input.fill(password);
  await unlock.click();
  await preview.waitFor({ state: 'visible' });
  await preview.getByText('In this backup', { exact: true }).waitFor();
  await preview.getByText('On this device now', { exact: true }).waitFor();
  const counts = await preview.innerText();
  assert.ok(counts.includes('Transactions · ' + original.data.transactions.length.toLocaleString('en')));
  assert.ok(counts.includes('Accounts · ' + original.data.accounts.length.toLocaleString('en')));
}
