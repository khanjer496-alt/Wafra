import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/controls';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import {
  BackupTooLargeError, encryptBackup, unlockBackup, validBackupPassword,
  type BackupFile, type BackupPreview,
} from '@/lib/backup-file';
import { t } from '@/lib/i18n';
import { settingsCopy } from '@/lib/settings-copy';
import { shareTextFile } from '@/lib/share-text';
import { parseBackupForRestore, useStore } from '@/lib/store';
import type { AppState } from '@/lib/types';

export type BackupRequest = { generation: number; file: BackupFile | null };

interface BackupSheetProps {
  request: BackupRequest;
  onClose: () => void;
  onRestored: () => void;
}

// Keep the rows visible when the preview first opened. Re-rendering for
// a background import must never silently broaden the scope of a restore.
const ledgerAtPreview = ({ transactions, accounts, bills, budgets, cardDues, goals }: AppState) =>
  ({ transactions, accounts, bills, budgets, cardDues, goals });
const sameLedger = (before: ReturnType<typeof ledgerAtPreview>, current: AppState) =>
  before.transactions === current.transactions && before.accounts === current.accounts &&
  before.bills === current.bills && before.budgets === current.budgets &&
  before.cardDues === current.cardDues && before.goals === current.goals;
const yieldToInput = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/** Mount for one request only. Neither the file nor the password enters the
 * router, storage, analytics or the clipboard. A null file starts an export. */
export function BackupSheet({ request, onClose, onRestored }: BackupSheetProps) {
  const { state, getStateGeneration, getStateSnapshot, exportBackup, restoreBackup, recordBackup, ensureDurable } = useStore();
  const cleared = usePrivacyGateCleared();
  const access = useRef(cleared);
  access.current = cleared;
  const lockEpoch = useRef(0);
  const copy = settingsCopy(state.language);
  const [preview, setPreview] = useState<BackupPreview | null>(request.file?.kind === 'preview' ? request.file : null);
  const [before, setBefore] = useState(() => ledgerAtPreview(state));
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  // A real backup this version cannot read. There is nothing to type or retry,
  // so the sheet explains it and only closes.
  const [refused, setRefused] = useState<string | null>(request.file?.kind === 'refused' ? copy.backupRefused : null);
  const [busy, setBusy] = useState(false);
  // When the shared file was made, while asking whether it was kept.
  const [madeAt, setMadeAt] = useState<number | null>(null);
  const active = useRef(true);
  const working = useRef(false);
  const persisting = useRef(false);
  const [write, setWrite] = useState<'idle' | 'saving' | 'failed'>('idle');
  const creating = request.file === null;
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => {
    if (!cleared) {
      lockEpoch.current++;
      setPassword('');
      setRepeat('');
    }
  }, [cleared]);

  const finish = () => {
    if (!active.current) return;
    active.current = false;
    setPassword('');
    setRepeat('');
    setPreview(null);
    onClose();
  };
  // A dismissal queued before the saving view renders must also wait.
  const close = () => { if (!persisting.current) finish(); };

  const submit = async () => {
    if (!active.current || working.current || write !== 'idle' || refused) return;
    const epoch = lockEpoch.current;
    const canContinue = () => active.current && access.current && epoch === lockEpoch.current &&
      getStateSnapshot().hydrated && getStateGeneration() === request.generation;
    if (!canContinue()) { setError(copy.backupChanged); return; }
    if (!preview && creating && !validBackupPassword(password)) {
      setError(copy.backupPasswordInvalid);
      return;
    }
    if (!preview && creating && password !== repeat) {
      setError(copy.backupMismatch);
      return;
    }
    working.current = true;
    setBusy(true);
    setError(null);
    setPassword('');
    setRepeat('');
    Keyboard.dismiss();
    try {
      if (preview) {
        // A queued import can land between this render and the tap. Never
        // replace a ledger whose current contents weren't in the preview.
        const current = getStateSnapshot();
        if (!sameLedger(before, current)) {
          setError(copy.backupChanged);
          return;
        }
        if (!restoreBackup(preview.content)) {
          setPreview(null);
          setRefused(copy.backupRefused);
          return;
        }
        persisting.current = true;
        setWrite('saving');
        setPreview(null);
        try {
          await ensureDurable();
        } catch {
          if (active.current) {
            setWrite('failed');
            setError(copy.backupWriteFailed);
          }
          return;
        } finally {
          persisting.current = false;
        }
        if (active.current) {
          onRestored();
          finish();
        }
      } else if (request.file?.kind === 'locked') {
        const result = await unlockBackup(request.file, password, parseBackupForRestore);
        await yieldToInput();
        if (!active.current) return;
        if (!canContinue()) setError(copy.backupChanged);
        else if (!result) setError(copy.backupLocked);
        else if (result.kind === 'refused') setRefused(copy.backupRefusedUnlocked);
        else {
          setBefore(ledgerAtPreview(getStateSnapshot()));
          setPreview(result);
        }
      } else if (creating) {
        const made = Date.now();
        const encrypted = await encryptBackup(exportBackup(), password);
        await yieldToInput();
        if (!active.current) return;
        if (!canContinue()) { setError(copy.backupChanged); return; }
        await shareTextFile('wafra-encrypted-backup.json', encrypted, {
          mimeType: 'application/json', dialogTitle: copy.encryptedBackup, shouldContinue: canContinue,
        });
        // A share sheet that was closed looks the same as a saved file, on both
        // phones. Only the person knows, and a wrong "last backup" is worse than none.
        if (active.current) setMadeAt(made);
      }
    } catch (failure) {
      if (active.current) setError(failure instanceof BackupTooLargeError ? copy.backupExportTooLarge
          : creating ? copy.backupFailed : copy.backupRefused);
    } finally {
      working.current = false;
      if (active.current) setBusy(false);
    }
  };

  // A React Native Modal is above the privacy cover. Do not mount it while
  // locked, including when returning from the system file picker.
  if (!cleared) return null;
  if (write === 'saving') {
    return <BottomSheet visible title={copy.backupPreview} onClose={close}
      dismissible={false} footer={<ThemedText type="small" accessibilityLiveRegion="polite">
        {t('restoreAction')}…
      </ThemedText>}>
      <View />
    </BottomSheet>;
  }
  const stale = !!preview && !sameLedger(before, state);
  const locale = state.language === 'ar' ? 'ar' : 'en';
  const counts = (accounts: number, transactions: number, bills: number) => [
    [copy.backupAccounts, accounts], [copy.backupTransactions, transactions], [copy.backupBills, bills],
  ].map(([label, value]) => `${label} · ${value.toLocaleString(locale)}`).join('\n');
  const title = refused ? copy.restoreTitle : madeAt !== null ? copy.backupKeptTitle
    : preview || write !== 'idle' ? copy.backupPreview : creating ? copy.encryptedBackup : copy.backupUnlock;
  const input = {
    secureTextEntry: true, autoCorrect: false, autoCapitalize: 'none', spellCheck: false,
    autoComplete: 'off', editable: !busy,
  } as const;

  return (
    <BottomSheet visible title={title} onClose={close} testID="backup-sheet">
      <View style={styles.body}>
        {refused ? (
          <ThemedText type="small" accessibilityRole="alert" accessibilityLiveRegion="polite">{refused}</ThemedText>
        ) : madeAt !== null ? (
          <ThemedText type="small" accessibilityLiveRegion="polite">{copy.backupKeptBody}</ThemedText>
        ) : preview ? (
          <View style={styles.body} testID="backup-restore-preview">
            <View style={styles.group}>
              <ThemedText type="smallBold" accessibilityRole="header">{copy.backupIncoming}</ThemedText>
              {preview.exportedAt && <ThemedText type="small">
                {`${copy.backupCreated} · ${new Date(preview.exportedAt).toLocaleString(locale)}`}
              </ThemedText>}
              <ThemedText type="small">{counts(preview.accounts, preview.transactions, preview.bills)}</ThemedText>
              {preview.firstDate && <ThemedText type="small">
                {`${copy.backupDates} · ${preview.firstDate}${preview.lastDate !== preview.firstDate ? ' – ' + preview.lastDate : ''}`}
              </ThemedText>}
            </View>
            <View style={styles.group}>
              <ThemedText type="smallBold" accessibilityRole="header">{copy.backupHere}</ThemedText>
              <ThemedText type="small">{counts(before.accounts.length, before.transactions.length, before.bills.length)}</ThemedText>
            </View>
            <ThemedText type="small" themeColor="expense">{copy.backupWarning}</ThemedText>
          </View>
        ) : write === 'idle' ? (
          <>
            <ThemedText type="small">{creating ? copy.backupChoosePassword : copy.backupUnlockHelp}</ThemedText>
            <TextField {...input} testID="backup-password" label={copy.backupPassword}
              value={password} onChangeText={value => { setPassword(value); setError(null); }} />
            {creating && <TextField {...input} testID="backup-repeat" label={copy.backupRepeatPassword}
              value={repeat} onChangeText={value => { setRepeat(value); setError(null); }} />}
          </>
        ) : null}
        {busy && <ThemedText type="small" accessibilityLiveRegion="polite">
          {creating ? copy.backupWorking : copy.backupOpening}
        </ThemedText>}
        {(stale || error) && <ThemedText type="small" accessibilityRole="alert" themeColor="expense">
          {stale ? copy.backupChanged : error}
        </ThemedText>}
        {madeAt !== null && <Button variant="filled" label={copy.backupKeptYes} onPress={() => {
          if (getStateGeneration() === request.generation) recordBackup(madeAt);
          finish();
        }} />}
        {write === 'idle' && !refused && madeAt === null && <Button variant={preview ? 'danger' : 'filled'}
          label={preview ? copy.backupReplace : creating ? copy.backupSave : copy.backupUnlock}
          disabled={busy || stale || (!preview && (!password || (creating && !repeat)))}
          onPress={() => void submit()} />}
        {preview ? <Button variant="ghost" label={copy.eraseKeep} onPress={close} disabled={busy} />
          : <Button variant="ghost" onPress={close}
            label={madeAt !== null ? copy.backupKeptNo : t(write === 'failed' || refused ? 'close' : 'cancel')} />}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.three },
  group: { gap: Spacing.one },
});
