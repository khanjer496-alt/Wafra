/**
 * Words for the crash screen (src/components/app-error-boundary.tsx).
 *
 * They live here, not in i18n.ts, because that screen is drawn when the app's
 * own providers may be what failed: it must not import anything that reads
 * the store or the saved language. This module imports nothing.
 *
 * The restart is not a cold start: the link the app was opened with is kept,
 * so a screen that fails on its way in can fail again. The last sentence is
 * for that case, and for a button that does nothing.
 */
export const APP_ERROR_COPY = {
  en: {
    title: 'Something went wrong',
    body: 'Wafra hit an unexpected problem showing this screen. Restart it to carry on. If that does not help, close Wafra and open it again.',
    restart: 'Restart Wafra',
  },
  ar: {
    title: 'حدث خطأ ما',
    body: 'واجه وفرة مشكلة غير متوقعة أثناء عرض هذه الشاشة. أعد تشغيله للمتابعة، وإذا لم يُفِد ذلك فأغلق وفرة وافتحه من جديد.',
    restart: 'إعادة تشغيل وفرة',
  },
} as const;

export type AppErrorLanguage = keyof typeof APP_ERROR_COPY;

/** The reason handed to the reload. Never shown to the person. */
export const APP_RESTART_REASON = 'Wafra crash screen';
