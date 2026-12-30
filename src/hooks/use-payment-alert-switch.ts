/**
 * The Settings row "Alert me on every charge": Wafra's switch and the phone's
 * permission as one answer (the rule is in payment-alert-switch.ts).
 *
 * Turning it on asks the phone, or opens the phone's settings when it will no
 * longer show its question. Coming back to Wafra, or to the page, reads the
 * phone again, so the row shows what was chosen there. Looking never asks.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useAppActive } from '@/hooks/use-app-active';
import { getChargeAlertPreference, setChargeAlertsEnabled } from '@/lib/background-relay';
import { getIosInstantAlertsEnabled, setIosInstantAlertsEnabled } from '@/lib/capture';
import { t } from '@/lib/i18n';
import { paymentAlertsOnPhone, requestVisibleNotificationPermission } from '@/lib/notifications';
import { paymentAlertRow, type PhoneAlerts } from '@/lib/payment-alert-switch';
import SmsReader from '../../modules/sms-reader';

/** Where Wafra keeps its own switch. Null when this build has no such alert. */
interface SwitchStore {
  read(): Promise<boolean | null>;
  write(enabled: boolean): Promise<void>;
}

const PHONE_SWITCH: SwitchStore = Platform.OS === 'ios'
  ? { read: getIosInstantAlertsEnabled, write: setIosInstantAlertsEnabled }
  : {
    read: async () => SmsReader?.getInstantAlerts?.() ?? null,
    write: async (enabled) => { SmsReader?.setInstantAlerts?.(enabled); },
  };

/** The old Shortcut relay's banner has a switch of its own. */
const RELAY_SWITCH: SwitchStore = {
  read: async () => (await getChargeAlertPreference()).enabled,
  write: (enabled) => setChargeAlertsEnabled(enabled),
};

export interface PaymentAlertSwitch {
  /** False until both answers are known, and on a build without the alert. */
  available: boolean;
  /** Switched on in Wafra, and the phone lets the alert through. */
  value: boolean;
  busy: boolean;
  /** Why it is off although it is switched on in Wafra; null when there is nothing to explain. */
  reason: string | null;
  setEnabled: (enabled: boolean) => Promise<void>;
}

export function usePaymentAlertSwitch(legacyRelay = false): PaymentAlertSwitch {
  const store = legacyRelay ? RELAY_SWITCH : PHONE_SWITCH;
  const active = useAppActive();
  const [known, setKnown] = useState<{ switchedOn: boolean | null; phone: PhoneAlerts } | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  // Only the newest reading counts: one that began before a tap must not undo it.
  const reading = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++reading.current;
    const [switchedOn, phone] = await Promise.all([
      store.read().catch(() => null),
      // A phone that cannot be read is not claimed to allow anything; turning the row on asks it.
      paymentAlertsOnPhone().catch((): PhoneAlerts => 'ask'),
    ]);
    if (mine === reading.current) setKnown({ switchedOn, phone });
  }, [store]);

  useFocusEffect(useCallback(() => {
    if (active) void refresh();
    return () => { reading.current += 1; };
  }, [active, refresh]));

  const setEnabled = useCallback(async (enabled: boolean) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      // Kept before the phone is asked, so someone who allows alerts in the
      // phone's settings comes back to a row that is on.
      await store.write(enabled);
      if (enabled) {
        const phone = await paymentAlertsOnPhone();
        if (phone === 'ask') await requestVisibleNotificationPermission();
        else if (phone === 'blocked') await Linking.openSettings();
      }
    } catch {
      // The reading below shows what was really stored and allowed.
    } finally {
      await refresh();
      working.current = false;
      setBusy(false);
    }
  }, [refresh, store]);

  const row = paymentAlertRow(known?.switchedOn === true, known?.phone ?? 'ask');
  return {
    available: known !== null && known.switchedOn !== null,
    value: row.value,
    busy,
    reason: row.offInPhone ? t('paymentAlertsOffInPhone') : null,
    setEnabled,
  };
}
