import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Pressable } from '@/components/ui/pressable';
import { useRouter } from '@/hooks/use-app-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from 'react-native';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { ThemedText } from '@/components/themed-text';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import { ActionPair } from '@/components/ui/band/action-pair';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { Fonts, Radius, Spacing, type BandPalette } from '@/constants/theme';
import { useAnnouncedError } from '@/hooks/use-announced-error';
import { useAppActive } from '@/hooks/use-app-active';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { importProcessingDisclosure } from '@/lib/import-processing-disclosure';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { createCaptureExecutor } from '@/lib/capture-executor';
import {
  clearStatementPickerCache,
  getImportCapabilities,
  uploadCsvStatement,
  uploadPdfStatement,
  type PickedStatement,
  type StatementDateOrder,
} from '@/lib/cloud-import';
import {
  CloudImportError,
  XLSX_CONTENT_TYPE,
  type ImportCapabilities,
  type StatementImportCoverage,
} from '@/lib/cloud-import-contract';
import {
  pendingIncomingStatementUri,
  takeIncomingStatement,
  takeSupersededIncomingStatements,
} from '@/lib/incoming-statement-file';
import {
  DEFAULT_RELAY_URL,
  getRelayConfig,
  pairDevice,
  RelayError,
  type RelayConfig,
} from '@/lib/relay';
import { useStore } from '@/lib/store';
import { SUPPLEMENT_COPY } from '@/lib/supplement-copy';
import { displayRegion } from '@/lib/ledger-money';
import { summarizeCoverage } from '@/lib/statement-coverage';
import { alreadyInWafra, countPhrase, nextUploadDelay } from '@/lib/statement-batch';
import { drainStatementQueue, holdsStatementRows, needsDateOrder, newStatementRange } from '@/lib/statement-import-flow';
import { statementsUsage } from '@/lib/usage-counts';
import { t } from '@/lib/i18n';
import { committed, failed } from '@/lib/haptics';
import { requestStoreReviewIfDue } from '@/lib/store-review';

type CoverageRange = { item: StatementImportCoverage | null; format: 'pdf' | 'csv' };
/** A statement file read afresh: its name (for the format only) and rows read. */
type StatementFileRead = { name: string; rows: number };

type Busy = 'connect' | 'capabilities' | 'statement' | null;

/** A picked copy kept until the person answers something: a PDF's password, or the order of a file's dates. */
type PendingProtectedPdf = {
  asset: PickedStatement;
  file: File | null;
  /** Its dates read both ways: why the day/month order is asked, in words. */
  dates?: string;
  /** Only its dates are asked about; it opens without a password. */
  open?: boolean;
};

/** What one import did with every row it read, for the result summary. */
type ImportSummary = {
  added: number;
  review: number;
  /** Rows the import service could not read as transactions. */
  skipped: number;
  /**
   * Rows read but matched to something already in the ledger. Known only once
   * filing finished, so absent while it is pending.
   */
  already?: number;
};

/** A handed-over statement claimed from its one-time token. */
type IncomingWaiting = { token: string; asset: PickedStatement };

/** One line per picked file, so a batch never fails or succeeds silently. */
type FileResult = {
  name: string;
  ok: boolean;
  detail: string;
};

/** A picked file's place in the batch while it is being read. */
type LiveFile = {
  name: string;
  status: 'waiting' | 'reading' | 'done' | 'locked' | 'failed';
  detail?: string;
};


/**
 * A pacing wait the Stop control can end at once: `wake` holds the way to
 * resolve it early until the timer fires.
 */
const sleep = (ms: number, wake?: { current: (() => void) | null }) => new Promise<void>((resolve) => {
  const timer = setTimeout(() => {
    if (wake) wake.current = null;
    resolve();
  }, ms);
  if (wake) wake.current = () => {
    clearTimeout(timer);
    wake.current = null;
    resolve();
  };
});
/** The person pressed Stop: the rest of the batch is reported "not sent". */
class BatchStopped extends Error {}
/** How long to back off after the relay still answers 429 despite pacing. */
const RATE_LIMIT_RETRY_MS = 61_000;
/**
 * Picker copies an upload is still reading. Module-level on purpose: an
 * import loop outlives the screen that started it, and a remounted screen's
 * cache cleanup must not delete the copy that loop is still sending.
 */
const inFlightPickerUris = new Set<string>();
/**
 * Every running batch, across all importer instances (this screen, the past
 * bank texts screen): how many are running and every picker copy they still
 * hold, sent or not. A second instance's mount cleanup must not delete a
 * copy another instance's batch has not reached yet, and a handed-over file
 * waits for that batch to finish.
 */
const statementBatches = { running: 0, copies: new Set<string>() };
/**
 * Locked PDFs waiting for their password, across all importer instances. The
 * password retry reads this copy, so another instance's cleanup must spare it.
 */
const awaitingPasswordCopies = new Set<string>();
/** Statement files a cleanup must spare: running batches, uploads in flight, locked PDFs and a just-handed-over file. */
function copiesInUse(): Set<string> {
  const keep = new Set([...inFlightPickerUris, ...statementBatches.copies, ...awaitingPasswordCopies]);
  const incoming = pendingIncomingStatementUri();
  if (incoming) keep.add(incoming);
  return keep;
}
/** Best-effort removal of a statement copy Wafra will not import. */
function discardStatementCopy(uri: string): void {
  try {
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  } catch {
    // The OS may already have reclaimed it.
  }
}

/** The results without the line of one file that waited for an answer; two files may share a name. */
function withoutLine(results: readonly FileResult[], name: string, detail: string): FileResult[] {
  const at = results.findIndex((result) => result.name === name && result.detail === detail);
  return results.filter((_, index) => index !== at);
}

function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));
}

/** A fixed visual state for the E2E design preview only; never set in the app. */
export interface SupplementImportsPreview {
  summary?: ImportSummary;
  progress?: { index: number; total: number };
  status?: string;
  error?: string;
  files?: FileResult[];
}

/** The two parts of the importer, for a screen that puts one on its band. */
interface SupplementImportsParts {
  /** The plain line, the upload disclosure and the choose-file control. */
  band: React.ReactNode;
  /** Files, results, the question a file needs answered (its password, its dates) and what to download. */
  sheet: React.ReactNode;
}

interface SupplementImportsProps {
  /** First-run setup: a footer to move on, with or without a statement. */
  onboarding?: { onContinue(): void };
  preview?: SupplementImportsPreview;
  /** The full statement screen can compare the saved ledger after filing. */
  reconciliation?: (sentToReview: boolean) => React.ReactNode;
  /**
   * Statement import frames the importer on the sand band: the choose-file
   * control goes on the band, the rest on the sheet. Without it both parts
   * stack on whatever sheet embeds the importer.
   */
  frame?: (parts: SupplementImportsParts) => React.ReactElement;
  /**
   * The one-time token for a statement iOS handed over ("Open in Wafra"),
   * from +native-intent. It is imported like one picked file, after the same
   * gates as the choose-file control.
   */
  incomingStatement?: string;
  /** The line that says what this is for; off where the screen around it already says so. */
  intro?: boolean;
}

export function SupplementImports({ onboarding, preview, frame, incomingStatement, reconciliation, intro = true }: SupplementImportsProps = {}) {
  const router = useRouter();
  const language = useLanguage();
  const copy = useMemo(() => ({ ...SUPPLEMENT_COPY[language],
    uploadDisclosure: importProcessingDisclosure(language, Platform.OS),
  }), [language]);
  const band = useBand('settings');
  const largeText = useLargeTextLayout();
  /** First-run setup ("Bring in your past spending") or the design preview. */
  const fromSetup = !!onboarding || !!preview;
  const {
    state,
    getStateSnapshot,
    getStateGeneration,
    importBatch,
    stageReviewAlerts,
    ensureDurable,
    setMarket,
    setLedgerMoney,
    stageStatementCoverage,
    recordUsageCounts,
  } = useStore();
  const captureExecutor = useMemo(
    () => createCaptureExecutor({
      ledger: {
        getState: getStateSnapshot,
        getStateGeneration,
        importBatch,
        stageReviewAlerts,
        ensureDurable,
        setMarket: (market) => setMarket(market),
      },
    }),
    [ensureDurable, getStateGeneration, getStateSnapshot, importBatch, setMarket, stageReviewAlerts],
  );

  const [cfg, setCfg] = useState<RelayConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [capabilities, setCapabilities] = useState<ImportCapabilities | null>(null);
  const [busy, setBusy] = useState<Busy>(preview?.progress ? 'statement' : null);
  const [error, setError] = useState<string | null>(preview?.error ?? null);
  const [status, setStatus] = useState<string | null>(preview?.status ?? null);
  const [pendingPdfs, setPendingPdfs] = useState<PendingProtectedPdf[]>([]);
  const [fileResults, setFileResults] = useState<FileResult[]>(preview?.files ?? []);
  const [liveFiles, setLiveFiles] = useState<LiveFile[]>([]);
  const [progress, setProgress] = useState<{ index: number; total: number } | null>(preview?.progress ?? null);
  const [summary, setSummary] = useState<ImportSummary | null>(preview?.summary ?? null);
  const [filesOpen, setFilesOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const aliveRef = useRef(true);
  const pendingPdfsRef = useRef<PendingProtectedPdf[]>([]);
  const pendingPdf = pendingPdfs[0] ?? null;
  const queuedRetryNeededRef = useRef(false);
  const queuedRetryInFlightRef = useRef(false);
  const queuedRetryContextRef = useRef<{
    files: number;
    accepted: number;
    rejected: number;
    pages: number;
    alreadyProcessed: number;
    ranges: readonly CoverageRange[];
    generation: number;
    reportedImported: number;
    totalRejected: number;
    /** Rows already filed for Review, or as a new due or bill, on earlier attempts. */
    reportedOther?: number;
    /** Files read afresh and not yet counted for usage counts; counted once, when filed. */
    readFiles?: readonly StatementFileRead[];
  } | null>(null);
  const [pdfPassword, setPdfPassword] = useState('');
  /** Chosen under "How it works" for the next imports; null lets the file's own dates decide. */
  const [dateOrder, setDateOrder] = useState<StatementDateOrder>(null);
  /** The order given for one file whose dates read both ways; it never passes to the next file. */
  const [dateAnswer, setDateAnswer] = useState<{ uri: string; order: StatementDateOrder } | null>(null);
  const pendingOrder = pendingPdf && dateAnswer?.uri === pendingPdf.asset.uri ? dateAnswer.order : null;
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);
  /** Stop pressed during a batch: finish the file being read, send no more. */
  const [stopping, setStopping] = useState(false);
  /** A pacing or rate-limit wait is running (Stop shows for one file too). */
  const [pacing, setPacing] = useState(false);
  const [incomingRetry, setIncomingRetry] = useState(0);
  /** The handed-over statement the confirmation card is asking about. */
  const [incomingPrompt, setIncomingPrompt] = useState<PickedStatement | null>(null);
  /** Files are still being sent (Stop has something to stop; filing has not begun). */
  const [sending, setSending] = useState(false);
  const stopRequestedRef = useRef(false);
  const stopWakeRef = useRef<(() => void) | null>(null);
  /** A handed-over statement claimed from its token, waiting for the person's Import. */
  const incomingRef = useRef<IncomingWaiting | null>(null);
  // App Lock and the foreground, for the card and for the check at the tap:
  // iOS hands over the URL before the app is active, so before App Lock has
  // had its chance to re-engage.
  const appActive = useAppActive();
  const privacyGateCleared = usePrivacyGateCleared();
  const privacyGateRef = useRef(privacyGateCleared);
  useEffect(() => {
    privacyGateRef.current = privacyGateCleared;
  }, [privacyGateCleared]);
  // A finished import that added rows is a good moment for the OS rating
  // prompt (never from first-run setup or the design preview). It waits until
  // nothing else is asked or wrong: no file still sending or filing, no
  // error, no password step.
  const importAddedRowsRef = useRef(false);
  useEffect(() => {
    if (!importAddedRowsRef.current || busy !== null || error !== null || pendingPdfs.length > 0) return;
    importAddedRowsRef.current = false;
    const ledger = getStateSnapshot();
    void requestStoreReviewIfDue({ onboarded: ledger.onboarded, ledgerRows: ledger.transactions.length,
      privacyGateCleared: privacyGateRef.current });
  }, [busy, error, getStateSnapshot, pendingPdfs.length, status, summary]);
  const coverage = useMemo(
    () => summarizeCoverage(state.statementCoverage ?? [], language, undefined, displayRegion()),
    [language, state.statementCoverage],
  );

  useEffect(() => {
    for (const pending of pendingPdfsRef.current) awaitingPasswordCopies.delete(pending.asset.uri);
    for (const pending of pendingPdfs) awaitingPasswordCopies.add(pending.asset.uri);
    pendingPdfsRef.current = pendingPdfs;
  }, [pendingPdfs]);

  useEffect(() => {
    aliveRef.current = true;
    // A statement copy left in the picker cache by an earlier session that
    // ended mid-import (app killed, crash) is cleared when the screen opens.
    clearStatementPickerCache(copiesInUse());
    return () => {
      aliveRef.current = false;
      const unclaimed = incomingRef.current;
      incomingRef.current = null;
      if (unclaimed) {
        inFlightPickerUris.delete(unclaimed.asset.uri);
        discardStatementCopy(unclaimed.asset.uri);
      }
      for (const pending of pendingPdfsRef.current) {
        awaitingPasswordCopies.delete(pending.asset.uri);
        if (inFlightPickerUris.has(pending.asset.uri)) continue;
        try {
          if (pending.file?.exists) pending.file.delete();
        } catch {
          // Picker cache cleanup is best effort.
        }
      }
      // And again on the way out, except a copy an upload is still reading.
      clearStatementPickerCache(copiesInUse());
    };
  }, []);

  const errorText = useCallback((value: unknown, maxRows?: number): string => {
    // Connecting this phone to the import service fails with the relay's own
    // error, before anything is uploaded, so "rows may still be queued" would
    // be false: say the service could not be reached.
    if (value instanceof RelayError) return value.retryable ? copy.errNetwork : copy.serviceError;
    if (!(value instanceof CloudImportError)) return copy.errUnexpected;
    if (value.code === 'network') return copy.errNetwork;
    if (value.code === 'unauthorized') return copy.errAuth;
    if (
      value.code === 'invalid_pdf' || value.code === 'pdf_required' ||
      value.code === 'invalid_csv' || value.code === 'csv_required'
    ) return copy.errInvalid;
    // The row cap is the relay's advertised one, never a number in the copy.
    if (value.code === 'too_many_rows' && maxRows !== undefined && maxRows > 0) {
      return interpolate(copy.errTooManyRows, { rows: maxRows });
    }
    if (value.code === 'too_large' || value.code === 'too_many_pages' || value.code === 'too_many_rows') return copy.errLarge;
    if (value.code === 'unreadable_pdf') return copy.errUnreadable;
    if (value.code === 'pdf_damaged') return copy.errPdfDamaged;
    if (value.code === 'pdf_encryption_unsupported') return copy.errPdfEncryption;
    if (value.code === 'invalid_xlsx') return copy.errXlsx;
    if (value.code === 'unsupported_file_type') return copy.errFileType;
    if (value.code === 'invalid_statement_file') return copy.errStatementFile;
    // A relay that reads the base64 header says when the typed password
    // itself cannot be used (too long, or a control character).
    if (value.code === 'pdf_password_invalid') return copy.errPasswordInvalid;
    if (value.code === 'pdf_too_long') return copy.errPdfTooLong;
    // The service answers "required" again when it could not use the password
    // it was sent (too long, or a line break), so the user's fix is the same.
    if (value.code === 'pdf_password_incorrect' || value.code === 'pdf_password_required') return copy.passwordWrong;
    if (value.code === 'unsupported_statement_format') return copy.errFormat;
    if (value.code === 'dates_without_year') return copy.errDatesNoYear;
    if (value.code === 'ambiguous_card_signs') return copy.errCardSigns;
    if (value.code === 'ambiguous_dates') return copy.errDates;
    if (value.code === 'statement_options_conflict') {
      const order = value.detail?.previousDateOrder;
      if (value.detail?.reason === 'parser') return copy.errParserRead;
      return order
        ? interpolate(copy.errOptionsConflictOrder, { order: order === 'day-first' ? copy.dateDayFirst : copy.dateMonthFirst })
        : copy.errOptionsConflict;
    }
    if (value.code === 'statement_currency_mismatch') return copy.errCurrencyMismatch;
    if (value.code === 'multiple_statement_accounts') return copy.errMultipleAccounts;
    if (value.code === 'queue_full') return copy.errQueueFull;
    if (value.code === 'rate_limited') return copy.errRate;
    if (value.code === 'service') return copy.serviceError;
    return copy.errUnexpected;
  }, [copy]);

  const loadCapabilities = useCallback(async (active: RelayConfig): Promise<ImportCapabilities | null> => {
    if (getStateSnapshot().privateMode) return null;
    setBusy('capabilities');
    setError(null);
    try {
      const loaded = await getImportCapabilities(active);
      setCapabilities(loaded);
      return loaded;
    } catch (e) {
      setCapabilities(null);
      setError(errorText(e));
      return null;
    } finally {
      setBusy(null);
    }
  }, [errorText, getStateSnapshot]);

  useEffect(() => {
    let live = true;
    if (preview) {
      setLoadingConfig(false);
      return () => { live = false; };
    }
    void getRelayConfig()
      .then((existing) => {
        if (!live) return;
        setCfg(existing);
        if (existing && !getStateSnapshot().privateMode) void loadCapabilities(existing);
      })
      .finally(() => {
        if (live) setLoadingConfig(false);
      });
    return () => { live = false; };
  }, [getStateSnapshot, loadCapabilities, preview]);

  /**
   * The secure import connection, made on the first "Choose file" tap. The
   * disclosure above that button says where files go; there is no separate
   * connect step to read first.
   */
  const connect = async (): Promise<{ cfg: RelayConfig; capabilities: ImportCapabilities } | null> => {
    if (loadingConfig || busy !== null) return null;
    if (!DEFAULT_RELAY_URL) {
      setError(copy.unavailable);
      return null;
    }
    setBusy('connect');
    setError(null);
    setStatus(null);
    try {
      const existing = await getRelayConfig();
      if (existing) {
        setCfg(existing);
        const loaded = await loadCapabilities(existing);
        return loaded ? { cfg: existing, capabilities: loaded } : null;
      }
      const connected = await pairDevice(DEFAULT_RELAY_URL);
      setCfg(connected);
      const loaded = await loadCapabilities(connected);
      committed();
      return loaded ? { cfg: connected, capabilities: loaded } : null;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const syncQueued = useCallback((generation: number) => drainStatementQueue(
    () => captureExecutor.execute('supplemental'),
    () => aliveRef.current && getStateGeneration() === generation && !getStateSnapshot().privateMode,
  ), [captureExecutor, getStateGeneration, getStateSnapshot]);

  // Ranges are recorded only after the accepted queue is durably filed.
  // recordStatementCoverage persists the full encrypted ledger on every call,
  // and awaiting it inside the per-file loop stalled the picker once per
  // statement — the "laggy import" report. Duplicate ranges (the same account
  // exported twice) collapse to one write here rather than one persist each.
  const rememberCoverage = useCallback(async (
    items: readonly CoverageRange[],
  ) => {
    const importedAt = Date.now();
    const seen = new Set<string>();
    for (const { item, format } of items) {
      if (!item) continue;
      const key = `${format}:${item.sourceKey}:${item.startDate}:${item.endDate}`;
      if (seen.has(key)) continue;
      seen.add(key);
      stageStatementCoverage({ ...item, format, importedAt });
    }
  }, [stageStatementCoverage]);

  // Why the sync failed, in words that carry no statement content. Import
  // errors are already user copy; a relay error is classified rather than
  // echoed, because its message is an English sentence from the transport
  // layer; anything else is named generically.
  const syncFailureReason = useCallback((value: unknown): string => {
    if (value instanceof CloudImportError) return errorText(value);
    if (value instanceof RelayError) return value.retryable ? copy.syncFailedOffline : copy.syncFailedUnknown;
    if (value instanceof Error && (value.message === copy.notHydrated || value.message === copy.unavailable)) {
      return value.message;
    }
    return copy.syncFailedUnknown;
  }, [copy, errorText]);

  /**
   * The batch summary. "Already in your ledger" is said only about rows the
   * phone actually received and found there; files the relay recognised as a
   * recent re-upload queued nothing, and say so instead.
   */
  const batchSummary = useCallback((
    context: { files: number; accepted: number; rejected: number; alreadyProcessed: number; already?: number },
    imported: number,
  ): string => {
    if (imported === 0 && context.alreadyProcessed === context.files) return copy.statementsAlreadyProcessed;
    return interpolate(imported > 0 ? copy.statementsSuccess : copy.statementsNoNew, {
      files: countPhrase(language, copy.filesCount, context.files),
      rows: countPhrase(language, copy.rowsRead, context.accepted),
      rejected: context.rejected,
      already: context.already ?? 0,
      imported,
    });
  }, [copy, language]);

  const finishQueuedImport = useCallback(async (
    files: number, accepted: number, rejected: number, pages: number,
    alreadyProcessed = 0, ranges: readonly CoverageRange[] = [],
    generation = getStateGeneration(), reportedImported = 0, totalRejected = rejected, isRetry = false,
    reportedOther = 0, readFiles: readonly StatementFileRead[] = [],
  ): Promise<boolean> => {
    const pending = queuedRetryContextRef.current;
    if (!isRetry && pending && pending.generation === generation) {
      readFiles = [...(pending.readFiles ?? []), ...readFiles];
      files += pending.files;
      accepted += pending.accepted;
      pages += pending.pages;
      alreadyProcessed += pending.alreadyProcessed;
      ranges = [...pending.ranges, ...ranges];
      reportedImported += pending.reportedImported;
      totalRejected += pending.totalRejected;
      reportedOther += pending.reportedOther ?? 0;
    }
    queuedRetryContextRef.current = null;
    setStatus(accepted > 0 ? interpolate(copy.acceptedFiling, { accepted }) : copy.queueFiling);
    const result = await syncQueued(generation);
    if (generation !== getStateGeneration() || !aliveRef.current) {
      queuedRetryNeededRef.current = false;
      queuedRetryContextRef.current = null;
      return false;
    }
    const imported = reportedImported + result.imported;
    const other = reportedOther + result.review + (result.filedOther ?? 0);
    // Every row read is added, sent to Review, filed as a due or bill, or
    // matched to something already in the ledger; the last is the remainder,
    // and is only known once filing has finished.
    const already = result.complete ? alreadyInWafra(accepted, imported, other) : undefined;
    setSummary(current => {
      // A file sent again after its question adds to the batch it came from.
      const known = already === undefined ? current?.already : (current?.already ?? 0) + already;
      return {
        added: (current?.added ?? 0) + result.imported,
        review: (current?.review ?? 0) + result.review,
        skipped: (current?.skipped ?? 0) + rejected,
        ...(known !== undefined ? { already: known } : {}),
      };
    });
    if (result.complete) {
      try {
        await rememberCoverage(ranges);
        await ensureDurable();
        if (generation !== getStateGeneration() || !aliveRef.current) return false;
        queuedRetryNeededRef.current = false;
        queuedRetryContextRef.current = null;
        // Anonymous usage counts (usage-counts.ts): one per file, once its rows
        // are durably filed. The context that carried them is cleared just
        // above, so a file is never counted twice.
        try {
          const usage = preview ? null : statementsUsage(readFiles, Date.now());
          if (usage) recordUsageCounts(usage);
        } catch { /* counting never fails the import */ }
        // Marked before the result is shown, so the render that shows it
        // (also on a background retry, when nothing is busy) runs the effect.
        if (imported > 0 && !fromSetup) importAddedRowsRef.current = true;
        setError(null);
        setStatus(files > 0 ? batchSummary({ files, accepted, rejected: totalRejected, alreadyProcessed, already }, imported) : copy.queueFiled);
        committed();
        return true;
      } catch (error) {
        result.error = error;
      }
    }
    setStatus(accepted > 0 ? interpolate(copy.acceptedPending, { accepted }) : copy.queuePending);
    setError(result.reason === 'review' ? copy.syncNeedsReview :
      interpolate(copy.syncFailed, { reason: syncFailureReason(result.error) }));
    queuedRetryNeededRef.current = true;
    // Counts already shown are not added again on the next attempt.
    queuedRetryContextRef.current = { files, accepted, rejected: 0, pages,
      alreadyProcessed, ranges, generation, reportedImported: imported, totalRejected, reportedOther: other, readFiles };
    failed();
    return false;
  }, [batchSummary, copy, ensureDurable, fromSetup, getStateGeneration, preview, recordUsageCounts, rememberCoverage,
    syncFailureReason, syncQueued]);

  useEffect(() => {
    if (!cfg || state.privateMode) return;
    const retryQueued = async () => {
      if (!queuedRetryNeededRef.current || queuedRetryInFlightRef.current || busy !== null) return;
      const context = queuedRetryContextRef.current;
      if (!context) return;
      queuedRetryInFlightRef.current = true;
      try {
        await finishQueuedImport(context.files, context.accepted, context.rejected, context.pages,
          context.alreadyProcessed, context.ranges, context.generation, context.reportedImported, context.totalRejected, true,
          context.reportedOther ?? 0, context.readFiles ?? []);
      } finally {
        queuedRetryInFlightRef.current = false;
      }
    };
    const timer = setTimeout(() => { void retryQueued(); }, 1_500);
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') void retryQueued();
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [busy, cfg, finishQueuedImport, state.privateMode]);

  const recoverQueuedRows = useCallback(async (generation: number) => {
    const progress = await syncQueued(generation);
    if (getStateGeneration() !== generation || !aliveRef.current) return { ...progress, progressStored: false };
    setSummary(current => ({ added: (current?.added ?? 0) + progress.imported,
      review: (current?.review ?? 0) + progress.review, skipped: current?.skipped ?? 0 }));
    const pending = queuedRetryContextRef.current;
    const matching = pending?.generation === generation ? pending : null;
    const progressStored = !!matching || !progress.complete;
    if (matching || !progress.complete) {
      queuedRetryNeededRef.current = true;
      const progressOther = progress.review + (progress.filedOther ?? 0);
      queuedRetryContextRef.current = matching
        ? { ...matching, reportedImported: matching.reportedImported + progress.imported,
            reportedOther: (matching.reportedOther ?? 0) + progressOther }
        : { files: 0, accepted: 0, rejected: 0, pages: 0, alreadyProcessed: 0, ranges: [],
            generation, reportedImported: progress.imported, totalRejected: 0, reportedOther: progressOther };
    }
    setStatus(progress.complete ? copy.queueFiled : copy.queuePending);
    return { ...progress, progressStored };
  }, [copy, getStateGeneration, syncQueued]);

  /** Why the order of a file's dates is asked: they read both ways, or it was read before in the order named. */
  const datesQuestion = (refusal: CloudImportError): string =>
    refusal.code === 'ambiguous_dates' ? copy.datesBody : errorText(refusal);

  /** What one successfully uploaded file contributed, in words. */
  const fileImportedDetail = (accepted: {
    acceptedRows: number; rejectedRows: number; cardSignRowsSkipped: number; alreadyProcessed: boolean;
  }): string => {
    if (accepted.alreadyProcessed) return copy.fileAlreadyProcessed;
    const rows = countPhrase(language, copy.rowsRead, accepted.acceptedRows);
    const parts = [accepted.rejectedRows > 0
      ? interpolate(copy.fileImportedSkipped, { rows, skipped: accepted.rejectedRows })
      : interpolate(copy.fileImported, { rows })];
    if (accepted.cardSignRowsSkipped > 0) {
      parts.push(interpolate(copy.cardSignSkipped, { count: accepted.cardSignRowsSkipped }));
    }
    return parts.join(' ');
  };

  /**
   * Upload a batch. Without `incoming` the person picks the files; with it,
   * that one statement is the whole batch: the one iOS handed over or, with
   * `answer`, a kept one whose day/month order the person has just given.
   */
  const pickAndUpload = async (
    cfg: RelayConfig, capabilities: ImportCapabilities, incoming?: PickedStatement, answer: StatementDateOrder = null,
  ): Promise<boolean> => {
    // False: returned before taking the files (a handed-over copy is the caller's to delete).
    if (pendingPdfs.length > 0 && !answer) return false;
    if (!state.ledgerMoney) {
      setCurrencySheetVisible(true);
      return false;
    }
    const generation = getStateGeneration();
    const current = getStateSnapshot();
    if (!current.hydrated || current.privateMode || !current.ledgerMoney) return false;
    const ledgerMoney = current.ledgerMoney;
    const order = answer ?? dateOrder;
    // A kept file joins the batch it came from: the other files keep their
    // lines, their figures and their own questions.
    const answered = answer && incoming ? incoming : null;
    const keptLines = answered ? withoutLine(fileResults, answered.name, copy.fileDates) : [];
    const stillPending = answered ? pendingPdfs.filter((item) => item.asset.uri !== answered.uri) : [];
    setError(null);
    setStatus(null);
    setFileResults(keptLines);
    if (answered) setPendingPdfs(stillPending);
    else if (!queuedRetryContextRef.current) setSummary(null);
    setFilesOpen(false);
    const pickedFiles: File[] = [];
    const retainedUris = new Set<string>();
    // Declared outside the try so a failure later in the batch still hands the
    // deferred locked PDFs to the password prompt instead of leaking their copies.
    const protectedPdfs: PendingProtectedPdf[] = [];
    // This batch's copies, held in the shared set until the batch is over.
    const batchUris: string[] = [];
    let counted = false;
    stopRequestedRef.current = false;
    setStopping(false);
    try {
      const picked: { canceled: boolean; assets: PickedStatement[] | null } = incoming
        ? { canceled: false, assets: [incoming] }
        : await DocumentPicker.getDocumentAsync({
            type: [...capabilities.pdf.accepts, ...capabilities.csv.accepts],
            copyToCacheDirectory: true,
            multiple: true,
          });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) return true;
      statementBatches.running += 1;
      counted = true;
      for (const asset of picked.assets) {
        batchUris.push(asset.uri);
        statementBatches.copies.add(asset.uri);
      }
      setBusy('statement');
      setSending(true);
      setLiveFiles(picked.assets.map((asset) => ({ name: asset.name, status: 'waiting' })));
      // Each file's row moves waiting → reading → done / locked / failed.
      const markFile = (position: number, status: LiveFile['status'], detail?: string) => {
        if (!aliveRef.current) return;
        setLiveFiles((current) => current.map((item, i) => i === position ? { ...item, status, detail } : item));
      };
      let recoveredImported = 0;
      let recoveredOther = 0;
      // Whether this phone holds any row of an earlier read the relay names.
      // Rows still waiting in the relay queue are filed first, so a file whose
      // rows are on their way is never read a second time.
      // Every id the relay knows for the file counts (its first read and any re-read).
      const holdsAfterFiling = async (importIds: readonly string[]): Promise<boolean> => {
        const holds = () => importIds.some((id) => holdsStatementRows(getStateSnapshot().transactions, id));
        if (holds()) return true;
        const progress = await recoverQueuedRows(generation);
        if (!progress.progressStored) {
          recoveredImported += progress.imported;
          recoveredOther += progress.review + (progress.filedOther ?? 0);
        }
        // An unfinished drain cannot prove the rows are absent.
        return !progress.complete || holds();
      };
      let acceptedRows = 0;
      let rejectedRows = 0;
      let pages = 0;
      let uploadedFiles = 0;
      let alreadyProcessedFiles = 0;
      const total = picked.assets.length;
      const fileResults: FileResult[] = [];
      // Files read afresh in this batch, counted only once the batch is filed.
      const readFiles: StatementFileRead[] = [];
      const coverage: { item: StatementImportCoverage | null; format: 'pdf' | 'csv' }[] = [];
      // The relay rate-limits each format separately; pace each below it.
      const starts: Record<'pdf' | 'csv', number[]> = { pdf: [], csv: [] };
      let limitReached = false;
      // Wait visibly, and give up the wait if the screen goes away or the
      // person presses Stop (which ends the wait at once).
      const waitFor = async (ms: number, position: number) => {
        const until = Date.now() + ms;
        setPacing(true);
        try {
          while (aliveRef.current && !stopRequestedRef.current && Date.now() < until) {
            setStatus(interpolate(copy.waitingForLimit, {
              seconds: Math.ceil((until - Date.now()) / 1000), index: position, total,
            }));
            await sleep(Math.min(1_000, until - Date.now()), stopWakeRef);
          }
        } finally {
          if (aliveRef.current) setPacing(false);
        }
        return aliveRef.current && !stopRequestedRef.current;
      };
      for (let index = 0; index < picked.assets.length; index += 1) {
        const asset = picked.assets[index];
        const file = Platform.OS === 'web' ? null : new File(asset.uri);
        if (file) pickedFiles.push(file);
        // Excel workbooks and structured statements go to the CSV endpoint,
        // like the text tables. A .pdf never does, whatever type the picker
        // reported (Android may call it octet-stream, which the relay lists
        // for structured files).
        // (Same list as cloud-import.ts CSV_ROUTE_FILE.)
        const csv = !/\.pdf$/i.test(asset.name) && (/\.(?:csv|tsv|xlsx|ofx|qfx|qif|xml|sta|mt940|940)$/i.test(asset.name) ||
          capabilities.csv.accepts.includes(asset.mimeType?.split(';', 1)[0].toLowerCase() ?? ''));
        const format = csv ? 'csv' : 'pdf';
        if (limitReached || stopRequestedRef.current || !aliveRef.current ||
            getStateGeneration() !== generation || getStateSnapshot().privateMode) {
          fileResults.push({ name: asset.name, ok: false, detail: copy.fileNotTried });
          markFile(index, 'failed', copy.fileNotTried);
          continue;
        }
        inFlightPickerUris.add(asset.uri);
        try {
          let accepted: Awaited<ReturnType<typeof uploadPdfStatement | typeof uploadCsvStatement>> | null = null;
          // Read the file again under a fresh identity when the relay's record
          // of an earlier read names rows this phone does not hold.
          let reread = false;
          for (let attempt = 0; accepted === null; attempt += 1) {
            const delay = nextUploadDelay(starts[format], Date.now());
            if (delay > 0 && !(await waitFor(delay, index + 1))) {
              throw stopRequestedRef.current ? new BatchStopped() : new CloudImportError('network');
            }
            // Stop pressed between files: this one is not sent.
            if (stopRequestedRef.current) throw new BatchStopped();
            if (getStateGeneration() !== generation || getStateSnapshot().privateMode || !aliveRef.current) throw new CloudImportError('network');
            setStatus(interpolate(copy.uploadingProgress, { index: index + 1, total }));
            setProgress({ index: index + 1, total });
            markFile(index, 'reading');
            starts[format].push(Date.now());
            try {
              accepted = csv
                ? await uploadCsvStatement(cfg, asset, capabilities, ledgerMoney, order, reread)
                : await uploadPdfStatement(cfg, asset, capabilities, ledgerMoney, undefined, order, reread);
              if (accepted.alreadyProcessed && !reread && accepted.statementImportId &&
                  !(await holdsAfterFiling(accepted.statementImportIds ?? [accepted.statementImportId]))) {
                reread = true;
                accepted = null;
                continue;
              }
            } catch (uploadError) {
              if (!reread && uploadError instanceof CloudImportError && uploadError.code === 'statement_options_conflict' &&
                  uploadError.detail?.statementImportId &&
                  !(await holdsAfterFiling(uploadError.detail.statementImportIds ?? [uploadError.detail.statementImportId]))) {
                reread = true;
                continue;
              }
              // One patient retry: pacing keeps the minute limit, so a 429 here
              // is usually the hourly budget, and a second one ends the batch.
              if (attempt === 0 && uploadError instanceof CloudImportError && uploadError.code === 'rate_limited') {
                if (await waitFor(RATE_LIMIT_RETRY_MS, index + 1)) continue;
                // Stopped during the back-off: nothing of this file was taken.
                if (stopRequestedRef.current) throw new BatchStopped();
              }
              throw uploadError;
            }
          }
          acceptedRows += accepted.acceptedRows;
          rejectedRows += accepted.rejectedRows;
          uploadedFiles += 1;
          if (accepted.alreadyProcessed) alreadyProcessedFiles += 1;
          else readFiles.push({ name: asset.name, rows: accepted.acceptedRows });
          if ('pages' in accepted && typeof accepted.pages === 'number') pages += accepted.pages;
          coverage.push({ item: newStatementRange(accepted, getStateSnapshot().transactions), format });
          fileResults.push({ name: asset.name, ok: true, detail: fileImportedDetail(accepted) });
          markFile(index, 'done', fileImportedDetail(accepted));
        } catch (e) {
          if (e instanceof BatchStopped) {
            fileResults.push({ name: asset.name, ok: false, detail: copy.fileNotTried });
            markFile(index, 'failed', copy.fileNotTried);
            continue;
          }
          if (!csv && e instanceof CloudImportError &&
              (e.code === 'pdf_password_required' || e.code === 'pdf_password_incorrect')) {
            // Retain every locked picker copy and ask for one password at a
            // time. Keeping the secrets sequential means Wafra can accept a
            // mixed batch of protected statements without ever holding a list
            // of passwords in memory or asking the user to re-pick skipped
            // files.
            retainedUris.add(asset.uri);
            fileResults.push({ name: asset.name, ok: false, detail: copy.fileLocked });
            markFile(index, 'locked', copy.fileLocked);
            protectedPdfs.push({ asset, file });
            continue;
          }
          if (e instanceof CloudImportError && needsDateOrder(e, order)) {
            // Only its dates are unclear: keep the copy, ask which comes
            // first, and send this same file again with the answer.
            retainedUris.add(asset.uri);
            fileResults.push({ name: asset.name, ok: false, detail: copy.fileDates });
            markFile(index, 'locked', copy.fileDates);
            protectedPdfs.push({ asset, file, open: true, dates: datesQuestion(e) });
            continue;
          }
          // Any other failure is this file's, not the batch's: record why and
          // carry on, so the files that did import still get their coverage
          // and their rows filed below.
          if (e instanceof CloudImportError && (e.code === 'rate_limited' || e.code === 'queue_full')) {
            limitReached = true;
            if (e.code === 'queue_full') {
              // A rejected upload may already have queued some rows. Drain
              // safely even when no file returned a success response, otherwise
              // this screen could never free its own full queue for a retry.
              const progress = await recoverQueuedRows(generation);
              if (!progress.progressStored) {
                recoveredImported += progress.imported;
                // Already counted as Needs review (or filed as a due or bill):
                // not to be called "already in Wafra" at the end of the batch.
                recoveredOther += progress.review + (progress.filedOther ?? 0);
              }
            }
          }
          const failedDetail = interpolate(copy.fileFailed, {
            reason: e instanceof Error && e.message === copy.notHydrated ? e.message : errorText(e, capabilities[format].maxRows),
          });
          fileResults.push({ name: asset.name, ok: false, detail: failedDetail });
          markFile(index, 'failed', failedDetail);
          continue;
        } finally {
          inFlightPickerUris.delete(asset.uri);
        }
        if (index + 1 < picked.assets.length) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }
      // Sending is over: filing always completes, so Stop has nothing left to stop.
      setSending(false);
      if (aliveRef.current) setFileResults([...keptLines, ...fileResults]);
      if (protectedPdfs.length > 0) {
        setPendingPdfs([...protectedPdfs, ...stillPending]);
        setPdfPassword('');
        setError(null);
      }
      if (uploadedFiles > 0) {
        await finishQueuedImport(uploadedFiles, acceptedRows, rejectedRows, pages, alreadyProcessedFiles, coverage, generation,
          recoveredImported, undefined, false, recoveredOther, readFiles);
      } else {
        // A file that was tried and failed is reported as a failure even
        // when Stop ended the rest of the batch. One with a question is neither.
        const unread = fileResults.filter((result) => !result.ok &&
          result.detail !== copy.fileLocked && result.detail !== copy.fileDates);
        if (stopRequestedRef.current && unread.every((result) => result.detail === copy.fileNotTried)) {
          setStatus(copy.batchStopped);
        } else {
          setStatus(null);
          if (unread.length > 0) failed();
        }
      }
    } catch (e) {
      if (protectedPdfs.length > 0) {
        setPendingPdfs([...protectedPdfs, ...stillPending]);
        setPdfPassword('');
      }
      setError(e instanceof Error && e.message === copy.notHydrated ? e.message : errorText(e));
      failed();
    } finally {
      for (const file of pickedFiles) {
        if (retainedUris.has(file.uri)) continue;
        try {
          if (file.exists) file.delete();
        } catch {
          // The OS may already have reclaimed this picker cache copy; the
          // remaining copies in the batch still get their turn.
        }
      }
      if (counted) statementBatches.running -= 1;
      for (const uri of batchUris) statementBatches.copies.delete(uri);
      stopRequestedRef.current = false;
      stopWakeRef.current = null;
      setStopping(false);
      setSending(false);
      setBusy(null);
      setProgress(null);
      if (aliveRef.current) setLiveFiles([]);
    }
    return true;
  };

  /**
   * Stop a running batch. The statement being sent is allowed to finish, so
   * an upload the service already accepted is never lost; a pacing or
   * rate-limit wait ends at once. The files not sent are listed "not sent",
   * and the rows already accepted are still filed below.
   */
  const stopBatch = () => {
    if (busy !== 'statement' || stopRequestedRef.current) return;
    stopRequestedRef.current = true;
    setStopping(true);
    stopWakeRef.current?.();
  };

  /** One tap: connect if needed, then open the file picker. */
  const chooseFile = async () => {
    if (loadingConfig || busy !== null || queuedRetryInFlightRef.current || pendingPdfs.length > 0) return;
    if (!state.ledgerMoney) {
      setCurrencySheetVisible(true);
      return;
    }
    const ready = await ensureConnection();
    if (!ready) return;
    await pickAndUpload(ready.cfg, ready.capabilities);
  };

  /** The import connection and what it accepts, connecting on first use. */
  const ensureConnection = async (): Promise<{ cfg: RelayConfig; capabilities: ImportCapabilities } | null> => {
    let ready: { cfg: RelayConfig; capabilities: ImportCapabilities } | null =
      cfg && capabilities ? { cfg, capabilities } : null;
    if (!ready && cfg) {
      const loaded = await loadCapabilities(cfg);
      ready = loaded ? { cfg, capabilities: loaded } : null;
    }
    if (!ready && !cfg) ready = await connect();
    return ready;
  };

  /** Delete a handed-over copy Wafra will not import, and stop sparing it. */
  const dropIncoming = (waiting: IncomingWaiting) => {
    inFlightPickerUris.delete(waiting.asset.uri);
    discardStatementCopy(waiting.asset.uri);
  };

  /** App Lock cleared and the app in the foreground, read at the moment of use. */
  const unlockedAndActive = () => privacyGateRef.current && AppState.currentState === 'active';

  /**
   * After the person taps Import on the card: the same connection,
   * capabilities and upload as one picked file. App Lock and the foreground
   * are checked again once connected, right before any byte is sent. If the
   * import service cannot be reached, or the upload returns before taking the
   * file, the copy is deleted rather than kept.
   */
  const importIncoming = async (waiting: IncomingWaiting) => {
    const ready = await ensureConnection();
    if (!ready || !aliveRef.current) {
      dropIncoming(waiting);
      return;
    }
    if (!unlockedAndActive()) {
      // Locked (or left) while connecting: ask again once unlocked.
      if (incomingRef.current) dropIncoming(waiting);
      else {
        incomingRef.current = waiting;
        setIncomingRetry((value) => value + 1);
      }
      return;
    }
    const taken = await pickAndUpload(ready.cfg, ready.capabilities, waiting.asset);
    // The upload loop deleted (or kept for its password) a copy it took.
    if (taken) inFlightPickerUris.delete(waiting.asset.uri);
    else dropIncoming(waiting);
  };

  /** Import on the confirmation card. */
  const confirmIncoming = () => {
    const waiting = incomingRef.current;
    if (!waiting || incomingPrompt?.uri !== waiting.asset.uri) return;
    // Re-checked at the tap, not only when the card was drawn.
    if (!unlockedAndActive()) return;
    if (loadingConfig || busy !== null || pendingPdfs.length > 0 || queuedRetryInFlightRef.current ||
        statementBatches.running > 0) return;
    const current = getStateSnapshot();
    if (!current.hydrated || !current.onboarded || current.privateMode) return;
    // The same rule as the choose-file control: a ledger currency first. The card stays.
    if (!current.ledgerMoney) {
      setCurrencySheetVisible(true);
      return;
    }
    incomingRef.current = null;
    setIncomingPrompt(null);
    void importIncoming(waiting);
  };

  /** Cancel on the confirmation card: nothing is sent, and the Inbox copy is deleted. */
  const cancelIncoming = () => {
    const waiting = incomingRef.current;
    incomingRef.current = null;
    setIncomingPrompt(null);
    if (waiting) dropIncoming(waiting);
  };

  useEffect(() => {
    // Copies a newer handed-over file replaced before they were claimed.
    for (const uri of takeSupersededIncomingStatements()) discardStatementCopy(uri);
    if (preview) return;
    if (incomingStatement && incomingRef.current?.token !== incomingStatement) {
      const claimed = takeIncomingStatement(incomingStatement);
      if (claimed) {
        const replaced = incomingRef.current;
        if (replaced) dropIncoming(replaced);
        // Spared by cache cleanup until it is imported or cancelled.
        inFlightPickerUris.add(claimed.uri);
        incomingRef.current = { token: incomingStatement, asset: { uri: claimed.uri, name: claimed.name } };
      }
    }
    const waiting = incomingRef.current;
    const show = (asset: PickedStatement | null) =>
      setIncomingPrompt((current) => (current?.uri ?? null) === (asset?.uri ?? null) ? current : asset);
    // The screen stays mounted (hidden) under first-run setup; a statement
    // opened then waits until setup is finished.
    if (!waiting || !state.hydrated || !state.onboarded) {
      show(null);
      return;
    }
    // Local-only mode: nothing is uploaded, and the copy is not kept for later.
    if (state.privateMode) {
      incomingRef.current = null;
      dropIncoming(waiting);
      show(null);
      return;
    }
    // Asked only in the foreground with App Lock cleared, and never while an
    // import (here or on another importer screen) is still running.
    const otherBatch = statementBatches.running > 0 || queuedRetryInFlightRef.current;
    if (!appActive || !privacyGateCleared || loadingConfig || busy !== null || pendingPdfs.length > 0 || otherBatch) {
      show(null);
      if (!otherBatch) return;
      const timer = setTimeout(() => setIncomingRetry((value) => value + 1), 1_000);
      return () => clearTimeout(timer);
    }
    show(waiting.asset);
  }, [appActive, busy, incomingRetry, incomingStatement, loadingConfig, pendingPdfs.length, preview, privacyGateCleared,
    state.hydrated, state.onboarded, state.privateMode]);

  const retryProtectedPdf = async () => {
    if (!cfg || !capabilities || !pendingPdf || !pdfPassword || busy !== null || queuedRetryInFlightRef.current) return;
    if (pendingPdf.dates && !pendingOrder) return;
    const current = getStateSnapshot();
    if (!current.hydrated || current.privateMode || !aliveRef.current) return;
    if (!current.ledgerMoney) {
      setCurrencySheetVisible(true);
      return;
    }
    const order = pendingPdf.dates ? pendingOrder : dateOrder;
    const generation = getStateGeneration();
    inFlightPickerUris.add(pendingPdf.asset.uri);
    setBusy('statement');
    setError(null);
    try {
      const accepted = await uploadPdfStatement(
        cfg,
        pendingPdf.asset,
        capabilities,
        current.ledgerMoney,
        pdfPassword,
        order,
      );
      const unlockedName = pendingPdf.asset.name;
      setFileResults((current) => [
        ...current.filter((result) => result.name !== unlockedName || result.detail !== copy.fileLocked),
        { name: unlockedName, ok: true, detail: fileImportedDetail(accepted) },
      ]);
      await finishQueuedImport(
        1, accepted.acceptedRows, accepted.rejectedRows, accepted.pages, accepted.alreadyProcessed ? 1 : 0,
        [{ item: newStatementRange(accepted, getStateSnapshot().transactions), format: 'pdf' }], generation,
        undefined, undefined, false, 0,
        accepted.alreadyProcessed ? [] : [{ name: unlockedName, rows: accepted.acceptedRows }],
      );
      try { if (pendingPdf.file?.exists) pendingPdf.file.delete(); } catch { /* best effort */ }
      setPendingPdfs((current) => current[0]?.asset.uri === pendingPdf.asset.uri
        ? current.slice(1)
        : current.filter((item) => item.asset.uri !== pendingPdf.asset.uri));
      setPdfPassword('');
    } catch (e) {
      if (e instanceof CloudImportError && needsDateOrder(e, order)) {
        // It opened, but its dates are unclear: the order is asked beside the
        // password, which is typed again because it is never kept.
        const dates = datesQuestion(e);
        setPendingPdfs((current) => current.map((item) => item.asset.uri === pendingPdf.asset.uri ? { ...item, dates } : item));
        return;
      }
      if (e instanceof CloudImportError && e.code === 'queue_full') await recoverQueuedRows(generation);
      setError(errorText(e, capabilities.pdf.maxRows));
      // A wrong or unusable password is the person's to retype, not a failure.
      if (!(e instanceof CloudImportError) ||
          (e.code !== 'pdf_password_incorrect' && e.code !== 'pdf_password_invalid')) failed();
    } finally {
      inFlightPickerUris.delete(pendingPdf.asset.uri);
      if (!aliveRef.current) {
        try { if (pendingPdf.file?.exists) pendingPdf.file.delete(); } catch { /* best effort */ }
      }
      // Clear the entered secret from React state after a failed attempt too.
      setPdfPassword('');
      setBusy(null);
    }
  };

  /** Send a kept file again, now that the person has said which comes first in its dates. */
  const importWithOrder = () => {
    if (!cfg || !capabilities || !pendingPdf?.open || !pendingOrder || busy !== null || queuedRetryInFlightRef.current) return;
    void pickAndUpload(cfg, capabilities, pendingPdf.asset, pendingOrder);
  };

  const cancelProtectedPdf = () => {
    if (!pendingPdf) return;
    try { if (pendingPdf.file?.exists) pendingPdf.file.delete(); } catch { /* best effort */ }
    // Its line pointed at the question, which goes now.
    const { asset: { name }, open } = pendingPdf;
    setFileResults((current) => [...withoutLine(current, name, open ? copy.fileDates : copy.fileLocked),
      { name, ok: false, detail: copy.fileNotTried }]);
    setPendingPdfs((current) => current[0]?.asset.uri === pendingPdf.asset.uri
      ? current.slice(1)
      : current.filter((item) => item.asset.uri !== pendingPdf.asset.uri));
    setPdfPassword('');
    setError(null);
  };

  // The question appears far from the button that led to it: say it on iPhone,
  // where the card's live region does nothing.
  useAnnouncedError(pendingPdf?.dates && busy === null
    ? [copy.datesTitle, pendingPdf.asset.name, pendingPdf.dates].join(' ') : undefined);

  const locked = state.privateMode;
  const pdfMb = capabilities ? Math.round(capabilities.pdf.maxBytes / 1048576) : 0;
  const csvMb = capabilities ? Math.round(capabilities.csv.maxBytes / 1048576) : 0;
  const reading = busy === 'statement';
  // Excel is named only when the import service says it reads workbooks.
  const excel = !!capabilities?.csv.enabled && capabilities.csv.accepts.includes(XLSX_CONTENT_TYPE);
  const formats = excel ? copy.formatsExcel : copy.formats;
  const showStop = reading && sending && (liveFiles.length > 1 || pacing);
  const failedFiles = fileResults.filter((result) => !result.ok);
  const shownFiles = filesOpen ? fileResults : failedFiles;
  const resultLabel = (result: FileResult) =>
    `${result.ok ? copy.resultOkLabel : copy.resultFailedLabel}: ${result.name}. ${result.detail}`;
  // A file that could not be imported is only a line in the results, so it is
  // said as well. One that waits for an answer or was never sent did not fail.
  const refused = busy === null ? failedFiles.filter(({ detail }) =>
    detail !== copy.fileLocked && detail !== copy.fileDates && detail !== copy.fileNotTried) : [];
  useAnnouncedError(error ?? (refused.map(resultLabel).join(' ') || undefined));
  const numbers = summary
    ? [
        { key: 'added', value: summary.added, label: copy.resultAdded, tone: band.statusOk },
        ...(summary.already !== undefined
          ? [{ key: 'already', value: summary.already, label: copy.resultAlready, tone: band.text }] : []),
        { key: 'review', value: summary.review, label: copy.resultReview, tone: summary.review > 0 ? band.statusNear : band.text },
        { key: 'skipped', value: summary.skipped, label: copy.resultSkipped, tone: band.textSecondary },
      ]
    : [];
  const framed = frame !== undefined;
  // The band part sits on the sand band when a screen frames it, on the
  // sheet when it is embedded (past bank texts, the setup preview).
  const ink = framed ? { text: band.onBand, secondary: band.onBandSecondary, rule: band.onBandSecondary }
    : { text: band.text, secondary: band.textSecondary, rule: band.rule };
  // The true privacy line, shown before the control that acts on it: files go
  // to Wafra's import service, are read there, then deleted.
  const disclosure = (
    <View style={styles.lineRow} testID="statement-privacy">
      <Icon name="lock" size={15} color={ink.secondary} />
      <ThemedText type="meta" style={[styles.grow, { color: ink.secondary }]}>
        {copy.uploadDisclosure}
      </ThemedText>
    </View>
  );
  const chooseLabel = busy === 'connect' || busy === 'capabilities' ? copy.connecting
    : reading ? copy.uploading : fileResults.length > 0 ? copy.chooseStatements : copy.chooseFile;
  const chooseDisabled = loadingConfig || busy !== null || pendingPdfs.length > 0 || !state.ledgerMoney;

  const lockedCount = pendingPdfs.filter((item) => !item.open).length;
  /** A locked PDF whose dates are unclear needs their order as well as its password. */
  const passwordReady = !pendingPdf?.dates || pendingOrder !== null;
  const datesHead = pendingPdf?.dates ? (
    <View style={styles.lineRow}>
      <FileTile palette={band} icon="calendar" />
      <View style={styles.grow}>
        <ThemedText type="smallBold" style={{ color: band.text }}>{copy.datesTitle}</ThemedText>
        <ThemedText type="meta" numberOfLines={1} style={{ color: band.text }}>{pendingPdf.asset.name}</ThemedText>
        <ThemedText type="meta" style={{ color: band.textSecondary }}>{pendingPdf.dates}</ThemedText>
      </View>
    </View>
  ) : null;
  const datesAnswer = pendingPdf?.dates ? (
    <DateOrderChoices palette={band} copy={copy} label={copy.datesTitle} value={pendingOrder}
      onChange={(order) => setDateAnswer({ uri: pendingPdf.asset.uri, order })} disabled={busy !== null} />
  ) : null;

  const bandPart = (
    <View style={styles.bandPart} testID="statement-band">
      {/* First-run setup already said this one step earlier. */}
      {!onboarding && intro && <ThemedText type="default" style={{ color: ink.text }}>{copy.intro}</ThemedText>}
      {!locked && (
        <>
          {/* Why the control below is off until a ledger currency is chosen. */}
          {!state.ledgerMoney && (
            <View style={styles.section} testID="statement-currency-prompt">
              <ThemedText type="smallBold" style={{ color: ink.text }}>{t('ledgerCurrencyTitle')}</ThemedText>
              <ThemedText type="meta" style={{ color: ink.secondary }}>{t('ledgerCurrencyBody')}</ThemedText>
              <EButton
                palette={band}
                variant="secondary"
                label={t('chooseLedgerCurrency')}
                onPress={() => setCurrencySheetVisible(true)}
                disabled={busy !== null}
              />
            </View>
          )}
          {disclosure}
          <Pressable
            testID="statement-choose"
            accessibilityRole="button"
            accessibilityLabel={chooseLabel}
            accessibilityHint={formats}
            accessibilityState={{ disabled: chooseDisabled, busy: busy !== null }}
            onPress={() => void chooseFile()}
            disabled={loadingConfig || busy !== null || pendingPdfs.length > 0 || !state.ledgerMoney}
            style={({ pressed }) => [styles.choose, { borderColor: ink.rule, opacity: chooseDisabled ? 0.5 : pressed ? 0.7 : 1 }]}>
            {busy !== null ? <ActivityIndicator color={ink.text} /> : <Icon name="upload" size={22} color={ink.text} strokeWidth={2} />}
            <ThemedText type="smallBold" style={[styles.chooseLabel, { color: ink.text }]}>{chooseLabel}</ThemedText>
          </Pressable>
          <ThemedText type="meta" style={[styles.center, { color: ink.secondary }]}>{formats}</ThemedText>
          {/* An order set beforehand stays for the next files; "How it works" is usually closed, so it is said here. */}
          {dateOrder && (
            <ThemedText type="meta" testID="statement-date-order" style={[styles.center, { color: ink.secondary }]}>
              {interpolate(copy.dateOrderSet, { order: dateOrder === 'day-first' ? copy.dateDayFirst : copy.dateMonthFirst })}
            </ThemedText>
          )}
        </>
      )}
    </View>
  );

  const sheetPart = (
    <View style={styles.root}>
      {locked ? (
        <View style={styles.section} testID="statement-private">
          <View style={styles.lineRow}>
            <Icon name="lock" size={18} color={band.statusNear} />
            <ThemedText type="smallBold" style={[styles.grow, { color: band.text }]}>{copy.privateTitle}</ThemedText>
          </View>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.privateBody}</ThemedText>
          <EButton palette={band} variant="secondary" label={copy.reviewPrivacy} onPress={() => router.push('/settings?section=privacy')} />
        </View>
      ) : (
        <>
          {/* A statement opened in Wafra from the Share Sheet or Files: nothing
              is paired or sent until the person taps Import here. */}
          {incomingPrompt && (
            <View testID="statement-incoming" style={styles.section} accessibilityLiveRegion="polite">
              <View style={styles.lineRow}>
                <FileTile palette={band} />
                <ThemedText type="smallBold" accessibilityRole="header" style={[styles.grow, { color: band.text }]}>
                  {interpolate(copy.incomingTitle, { name: incomingPrompt.name })}
                </ThemedText>
              </View>
              <View style={styles.lineRow} testID="statement-incoming-privacy">
                <Icon name="lock" size={15} color={band.textSecondary} />
                <ThemedText type="meta" style={[styles.grow, { color: band.textSecondary }]}>
                  {copy.uploadDisclosure}
                </ThemedText>
              </View>
              <ActionPair palette={band}
                action={{ testID: 'statement-incoming-import', label: copy.incomingImport, onPress: confirmIncoming,
                  accessibilityHint: copy.uploadDisclosure, disabled: busy !== null }}
                wayOut={{ testID: 'statement-incoming-cancel', label: copy.incomingCancel, onPress: cancelIncoming }} />
            </View>
          )}

          {reading && (
            <View
              testID="statement-progress"
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={status ?? copy.uploading}
              accessibilityValue={progress ? { min: 0, max: progress.total, now: progress.index } : undefined}
              style={styles.section}>
              <View style={styles.lineRow}>
                <ActivityIndicator color={band.tint} />
                <ThemedText type="smallBold" style={[styles.grow, { color: band.text }]}>
                  {progress ? interpolate(copy.progressLabel, progress) : copy.uploading}
                </ThemedText>
              </View>
              {progress && (
                <View style={[styles.track, { backgroundColor: band.glyphGround }]}>
                  <View style={[styles.fill, {
                    backgroundColor: band.tint,
                    width: `${Math.round((progress.index / progress.total) * 100)}%`,
                  }]} />
                </View>
              )}
              {/* The bar already says "2 of 3"; the status line adds only waits and filing. */}
              {status && status !== interpolate(copy.uploadingProgress, progress ?? { index: 0, total: 0 })
                ? <ThemedText type="meta" style={{ color: band.textSecondary }}>{status}</ThemedText> : null}
            </View>
          )}

          {/* Stop a batch: the statement being read finishes; the rest are not sent. */}
          {showStop && (
            <View style={[styles.actions, largeText && styles.actionsStacked]}>
              <EButton
                testID="statement-stop"
                palette={band}
                variant="secondary"
                label={stopping ? copy.stoppingBatch : copy.stopBatch}
                accessibilityHint={copy.stopBatchHint}
                reserveLabels={[copy.stopBatch, copy.stoppingBatch]}
                onPress={stopBatch}
                disabled={stopping}
                style={!largeText && styles.action}
              />
            </View>
          )}

          {reading && liveFiles.length > 1 && (
            <View testID="statement-file-status" style={styles.files}>
              {liveFiles.map((file, index) => {
                const statusText = file.status === 'waiting'
                  ? copy.fileStatusWaiting
                  : file.status === 'reading'
                    ? copy.fileStatusReading
                    : file.detail ?? '';
                return (
                  <FileRow
                    key={`${index}:${file.name}`}
                    palette={band}
                    name={file.name}
                    status={statusText}
                    tone={file.status === 'done' ? 'ok' : file.status === 'failed' ? 'over'
                      : file.status === 'locked' ? 'near' : 'quiet'}
                    busy={file.status === 'reading'}
                    last={index === liveFiles.length - 1}
                    accessibilityLabel={interpolate(copy.fileStatusLabel, { name: file.name, status: statusText })}
                  />
                );
              })}
            </View>
          )}

          {summary && !reading && (
            <View
              testID="statement-result-summary"
              accessible
              accessibilityRole="summary"
              accessibilityLiveRegion="polite"
              accessibilityLabel={summary.already !== undefined
                ? interpolate(copy.summaryLabelWithAlready, {
                  added: summary.added, already: summary.already, review: summary.review, skipped: summary.skipped })
                : interpolate(copy.summaryLabel, { added: summary.added, review: summary.review, skipped: summary.skipped })}
              style={styles.summary}>
              {numbers.map((item) => (
                <View key={item.key} style={styles.summaryCell}>
                  <ThemedText tabular style={[styles.summaryFigure, { color: item.tone }]}>{item.value}</ThemedText>
                  <ThemedText type="meta" style={{ color: band.textSecondary }}>{item.label}</ThemedText>
                </View>
              ))}
            </View>
          )}

          {!reading && status && (!summary || error) ? (
            <View style={styles.lineRow} accessibilityLiveRegion="polite">
              <Icon name="check" size={17} color={band.statusOk} />
              <ThemedText type="meta" style={[styles.grow, { color: band.text }]}>{status}</ThemedText>
            </View>
          ) : null}

          {fileResults.length > 0 && !reading && (
            <View style={styles.files} testID="statement-file-results">
              {shownFiles.map((result, index) => (
                <FileRow
                  key={`${index}:${result.name}`}
                  palette={band}
                  name={result.name}
                  status={result.detail}
                  tone={result.ok ? 'ok' : 'over'}
                  last={index === shownFiles.length - 1}
                  live={refused.includes(result)}
                  accessibilityLabel={resultLabel(result)}
                />
              ))}
              {fileResults.length > failedFiles.length && (
                <EButton
                  palette={band}
                  variant="quiet"
                  label={filesOpen ? copy.hideFiles : interpolate(copy.showFiles, { count: fileResults.length })}
                  onPress={() => setFilesOpen((value) => !value)}
                />
              )}
            </View>
          )}

          {/* Asked only about a file whose dates really read both ways. */}
          {pendingPdf?.open && !reading && (
            <View style={styles.section} testID="statement-dates" accessibilityLiveRegion="polite">
              {datesHead}
              {datesAnswer}
              <ActionPair palette={band}
                action={{ label: copy.incomingImport, onPress: importWithOrder, disabled: !pendingOrder || busy !== null }}
                wayOut={{ label: copy.passwordCancel, onPress: cancelProtectedPdf, disabled: busy !== null }} />
            </View>
          )}

          {pendingPdf && !pendingPdf.open && (
            <View style={styles.section} testID="statement-password">
              {pendingPdf.dates ? (
                <>
                  {datesHead}
                  {datesAnswer}
                  <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.passwordBody}</ThemedText>
                </>
              ) : (
                <View style={styles.lineRow}>
                  <FileTile palette={band} icon="lock" />
                  <View style={styles.grow}>
                    <ThemedText type="smallBold" style={{ color: band.text }}>{copy.passwordTitle}</ThemedText>
                    <ThemedText type="meta" numberOfLines={1} style={{ color: band.text }}>{pendingPdf.asset.name}</ThemedText>
                    <ThemedText type="meta" style={{ color: band.textSecondary }}>
                      {lockedCount > 1
                        ? interpolate(copy.passwordQueueBody, { count: lockedCount })
                        : copy.passwordBody}
                    </ThemedText>
                  </View>
                </View>
              )}
              <TextField
                label={copy.passwordLabel}
                value={pdfPassword}
                onChangeText={(value) => { setPdfPassword(value); setError(null); }}
                placeholder={copy.passwordPlaceholder}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                autoFocus
                returnKeyType="go"
                onSubmitEditing={() => { if (pdfPassword && passwordReady && busy === null) void retryProtectedPdf(); }}
              />
              <ActionPair palette={band}
                action={{ label: busy === 'statement' ? copy.uploading : copy.passwordRetry,
                  onPress: () => void retryProtectedPdf(), disabled: !pdfPassword || !passwordReady || busy !== null }}
                wayOut={{ label: copy.passwordCancel, onPress: cancelProtectedPdf, disabled: busy !== null }} />
            </View>
          )}

          {error && (
            <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.lineRow}>
              <Icon name="alert" size={17} color={band.statusOver} />
              <ThemedText type="meta" style={[styles.grow, { color: band.statusOver }]}>{error}</ThemedText>
            </View>
          )}
          {cfg && !capabilities && busy === null && !loadingConfig && error && (
            <EButton palette={band} variant="secondary" label={copy.retry} onPress={() => void loadCapabilities(cfg)} />
          )}

          {!fromSetup && !reading && !pendingPdf && !incomingPrompt && appActive && privacyGateCleared && reconciliation?.((summary?.review ?? 0) > 0)}

          {/* What to download: the statement the button above asks for. */}
          <View testID="statement-download-hint" style={styles.section}>
            <ThemedText type="smallBold" accessibilityRole="header" style={[styles.sectionTitle, { color: band.text }]}>
              {copy.downloadTitle}
            </ThemedText>
            {[copy.downloadStep, Platform.OS === 'android' ? copy.findStepAndroid : copy.findStepIos].map((line, index) => (
              <View key={line} style={styles.hintRow} accessible accessibilityLabel={`${index + 1}. ${line}`}>
                <View style={[styles.hintNumber, { borderColor: band.text }]}>
                  <ThemedText type="micro" style={{ color: band.text }}>{index + 1}</ThemedText>
                </View>
                <ThemedText type="small" style={[styles.grow, { color: band.text }]}>{line}</ThemedText>
              </View>
            ))}
          </View>

          {coverage.length > 0 && (
            <View style={styles.section} testID="statement-coverage">
              <ThemedText type="smallBold" accessibilityRole="header" style={[styles.sectionTitle, { color: band.text }]}>
                {copy.coverageTitle}
              </ThemedText>
              {coverage.map((item) => {
                return (
                  <View key={item.sourceKey} style={[styles.coverageRow, { borderTopColor: band.rule }]}>
                    <View style={styles.coverageHead}>
                      <ThemedText type="smallBold" style={[styles.coverageLabel, { color: band.text }]}>
                        {item.sourceKey === 'bank-statements' ? copy.coverageUnidentifiedLabel : item.label}
                      </ThemedText>
                      <ThemedText type="meta" tabular style={{ color: band.textSecondary }}>{item.range}</ThemedText>
                    </View>
                    <ThemedText type="meta" style={{ color: band.textSecondary }}>
                      {copy.coverageRangeOnly}
                    </ThemedText>
                  </View>
                );
              })}
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy.howItWorks}
            accessibilityState={{ expanded: detailsOpen }}
            onPress={() => setDetailsOpen((value) => !value)}
            style={({ pressed }) => [styles.howLink, { opacity: pressed ? 0.7 : 1 }]}>
            <ThemedText type="smallBold" style={{ color: band.tint }}>{copy.howItWorks}</ThemedText>
            <Icon name={detailsOpen ? 'chevron-down' : 'chevron-right'} size={14} color={band.tint} />
          </Pressable>
          {detailsOpen && (
            <View style={[styles.privacy, { borderTopColor: band.rule }]} testID="statement-how-it-works">
              <ThemedText type="small" style={{ color: band.text }}>{copy.privacyTitle}</ThemedText>
              <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.privacyBody}</ThemedText>
              <ThemedText type="meta" style={{ color: band.textSecondary }}>
                {interpolate(copy.statementBody, { formats })}
              </ThemedText>
              {capabilities && (
                <ThemedText type="nano" tabular style={{ color: band.textSecondary }}>
                  {interpolate(copy.statementLimits, {
                    pdfMb, csvMb, pages: capabilities.pdf.maxPages, rows: capabilities.pdf.maxRows,
                    tables: excel ? copy.tableFormatsExcel : copy.tableFormats,
                  })}
                </ThemedText>
              )}
              {/* How dates in the file are read, and the order for someone who knows it beforehand. */}
              <ThemedText type="small" style={{ color: band.text }}>{copy.dateFormatTitle}</ThemedText>
              <View testID="statement-date-note">
                <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.dateAutoNote}</ThemedText>
              </View>
              <DateOrderChoices palette={band} copy={copy} label={copy.dateFormatTitle} detect
                value={dateOrder} onChange={setDateOrder} disabled={busy !== null} />
            </View>
          )}
        </>
      )}

      {onboarding && (
        <View style={styles.onboardingFooter}>
          <EButton
            palette={band}
            label={summary ? copy.continue : copy.later}
            variant={summary ? 'primary' : 'quiet'}
            onPress={onboarding.onContinue}
            disabled={busy !== null}
          />
        </View>
      )}
      <LedgerCurrencySheet
        visible={currencySheetVisible}
        value={state.ledgerMoney?.currency ?? null}
        onClose={() => setCurrencySheetVisible(false)}
        onSelect={setLedgerMoney}
      />
    </View>
  );

  if (frame) return frame({ band: bandPart, sheet: sheetPart });
  return (
    <View style={styles.root}>
      {bandPart}
      {sheetPart}
    </View>
  );
}

/**
 * Which comes first in the file's dates, each answer with what 04/09 means in
 * it. `detect` adds "Detect automatically" for choosing before an import; the
 * question about one unclear file has no such answer, so it starts with none.
 */
function DateOrderChoices({ palette, copy, label, value, onChange, disabled, detect = false }: {
  palette: BandPalette;
  copy: { dateDetect: string; dateDayFirst: string; dateDayFirstExample: string; dateMonthFirst: string; dateMonthFirstExample: string };
  label: string;
  value: StatementDateOrder;
  onChange: (order: StatementDateOrder) => void;
  disabled: boolean;
  detect?: boolean;
}) {
  const options: { order: StatementDateOrder; name: string; example?: string }[] = [
    ...(detect ? [{ order: null, name: copy.dateDetect }] : []),
    { order: 'day-first', name: copy.dateDayFirst, example: copy.dateDayFirstExample },
    { order: 'month-first', name: copy.dateMonthFirst, example: copy.dateMonthFirstExample },
  ];
  return (
    <View style={styles.dateChoices} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(({ order, name, example }) => {
        const on = value === order;
        return (
          <Pressable key={name} testID={`statement-dates-${order ?? 'detect'}`} accessibilityRole="radio"
            accessibilityLabel={example ? `${name}. ${example}` : name}
            aria-checked={on} aria-disabled={disabled} accessibilityState={{ checked: on, disabled }}
            onPress={() => onChange(order)} disabled={disabled}
            style={({ pressed }) => [styles.dateChoice, { backgroundColor: palette.card, borderColor: on ? palette.tint : palette.rule,
              borderWidth: on ? 2 : 1, opacity: pressed || disabled ? 0.7 : 1 }]}>
            <View style={[styles.radio, { borderColor: on ? palette.tint : palette.textSecondary }]}>
              {on ? <View style={[styles.radioDot, { backgroundColor: palette.tint }]} /> : null}
            </View>
            <View style={styles.grow}>
              <ThemedText type="smallBold" style={{ color: palette.text }}>{name}</ThemedText>
              {example ? <ThemedText type="meta" style={{ color: palette.textSecondary }}>{example}</ThemedText> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The statement's document tile: a small card with a rule, the glyph in the secondary ink. */
function FileTile({ palette, icon = 'receipt' }: { palette: BandPalette; icon?: 'receipt' | 'lock' | 'calendar' }) {
  return (
    <View testID="statement-file-tile" style={[styles.fileTile, { backgroundColor: palette.card, borderColor: palette.rule }]}>
      <Icon name={icon} size={20} color={palette.textSecondary} strokeWidth={1.8} />
    </View>
  );
}

/**
 * One picked file: the document tile, its name, and its status in the
 * status colour (added in green, a failure in red, locked in amber, waiting
 * and reading in the secondary ink).
 */
function FileRow({ palette, name, status, tone, busy = false, last, live = false, accessibilityLabel }: {
  palette: BandPalette;
  name: string;
  status: string;
  tone: 'ok' | 'near' | 'over' | 'quiet';
  busy?: boolean;
  last: boolean;
  /** Read by TalkBack when it appears: bad news nobody would otherwise hear. */
  live?: boolean;
  accessibilityLabel: string;
}) {
  const color = tone === 'ok' ? palette.statusOk : tone === 'near' ? palette.statusNear
    : tone === 'over' ? palette.statusOver : palette.textSecondary;
  return (
    <View
      style={[styles.fileRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.rule }]}
      accessible
      accessibilityLiveRegion={live ? 'polite' : undefined}
      accessibilityLabel={accessibilityLabel}>
      <FileTile palette={palette} />
      <View style={styles.grow}>
        <ThemedText type="smallBold" numberOfLines={1} style={{ color: palette.text }}>{name}</ThemedText>
        <View style={styles.fileStatus}>
          {busy ? <ActivityIndicator size="small" color={palette.textSecondary} /> : null}
          <ThemedText type="meta" style={[styles.grow, { color }]}>{status}</ThemedText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dateChoices: { gap: Spacing.two },
  dateChoice: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.three - 2,
    borderRadius: 16,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  root: { gap: Spacing.four },
  bandPart: { gap: Spacing.two + Spacing.one },
  choose: {
    minHeight: 96,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: 22,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    // A wrapping row aligns its lines by alignContent (default flex-start),
    // which left the icon and label at the top of the 96pt box.
    alignContent: 'center',
    justifyContent: 'center',
    gap: Spacing.two + 2,
  },
  chooseLabel: { fontSize: 16, lineHeight: 22, textAlign: 'center', flexShrink: 1 },
  center: { textAlign: 'center' },
  section: { gap: Spacing.two + 2 },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  lineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + 2 },
  grow: { flex: 1, minWidth: 0, gap: Spacing.half },
  hintRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + Spacing.one },
  hintNumber: {
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  track: { height: 6, borderRadius: Radius.full, overflow: 'hidden' },
  fill: { height: 6, borderRadius: Radius.full },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  summaryCell: { flexGrow: 1, flexBasis: 80, gap: Spacing.half },
  summaryFigure: { fontFamily: Fonts.sansSemi, fontVariant: ['tabular-nums'], fontSize: 30, lineHeight: 36, letterSpacing: -1 },
  files: { gap: 0 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 13 },
  fileTile: { width: 40, height: 48, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  fileStatus: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two },
  actionsStacked: { flexDirection: 'column' },
  action: { flex: 1 },
  coverageRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two, gap: Spacing.half },
  coverageHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.two, flexWrap: 'wrap' },
  coverageLabel: { flexShrink: 1 },
  howLink: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: Spacing.one, alignSelf: 'flex-start' },
  privacy: {
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.three,
  },
  onboardingFooter: { paddingTop: Spacing.two },
});
