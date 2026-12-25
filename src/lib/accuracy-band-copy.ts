import { arCount, enCount } from '@/lib/details-copy';

/**
 * Words Improve accuracy speaks on its sand band (design language E): the
 * count under the plain title and the coverage stat tiles. The coverage
 * sentences themselves, the share actions and the group names stay in
 * i18n.ts, where their contract tests read them. English and Arabic carry
 * identical keys (accuracy-band-copy.test.cjs).
 */
export const accuracyBandCopyTables = {
  en: {
    /** Under the title: how many message formats the list holds. */
    toCheck: (count: number): string => `${enCount(count, 'message format', 'message formats')} to check`,
    messagesRead: 'Messages read',
    shopsNamed: 'Shops named',
    categorised: 'Categorised',
    /** Of the purchases Wafra was asked to sort, how many it did. */
    sorted: (done: number, total: number): string => {
      if (total === 0) return 'Wafra hasn’t been asked about any purchases yet.';
      const many = total.toLocaleString('en-US');
      if (done >= total) {
        return `Wafra sorted ${total === 1 ? 'the one purchase' : total === 2 ? 'both purchases' : `all ${many} purchases`} it was asked about.`;
      }
      if (done === 0) {
        return `Wafra didn’t sort ${total === 1 ? 'the one purchase' : total === 2 ? 'either of the 2 purchases' : `any of the ${many} purchases`} it was asked about.`;
      }
      return `Wafra sorted ${done.toLocaleString('en-US')} of the ${many} purchases it was asked about.`;
    },
    /** The denominator under a tile's figure: "of 505". */
    of: (total: number): string => `of ${total.toLocaleString('en-US')}`,
    tileSpoken: (label: string, count: number, total: number | null): string =>
      total === null ? `${label}: ${count}` : `${label}: ${count} of ${total}`,
  },
  ar: {
    toCheck: (count: number): string => `${arCount(count, { one: 'صيغة رسالة واحدة', two: 'صيغتا رسالة', few: 'صيغ رسائل', many: 'صيغة رسالة', other: 'صيغة رسالة' })} للمراجعة`,
    messagesRead: 'رسائل مقروءة',
    shopsNamed: 'متاجر مسمّاة',
    categorised: 'مصنّفة',
    sorted: (done: number, total: number): string => {
      if (total === 0) return 'لم يُطلب من وفرة تصنيف أي عملية شراء بعد.';
      const count = total.toLocaleString('en-US');
      if (done >= total) {
        if (total === 1) return 'صنّف وفرة عملية الشراء الوحيدة التي سُئل عنها.';
        if (total === 2) return 'صنّف وفرة عمليتي الشراء اللتين سُئل عنهما.';
        return `صنّف وفرة كل عمليات الشراء التي سُئل عنها، وعددها ${count}.`;
      }
      if (done === 0) {
        if (total === 1) return 'لم يصنّف وفرة عملية الشراء الوحيدة التي سُئل عنها.';
        if (total === 2) return 'لم يصنّف وفرة أياً من عمليتي الشراء اللتين سُئل عنهما.';
        return `لم يصنّف وفرة أياً من عمليات الشراء التي سُئل عنها، وعددها ${count}.`;
      }
      if (total === 2) return 'صنّف وفرة واحدة من عمليتي الشراء اللتين سُئل عنهما.';
      return `صنّف وفرة ${done.toLocaleString('en-US')} من عمليات الشراء التي سُئل عنها، وعددها ${count}.`;
    },
    of: (total: number): string => `من ${total.toLocaleString('en-US')}`,
    tileSpoken: (label: string, count: number, total: number | null): string =>
      total === null ? `${label}: ${count}` : `${label}: ${count} من ${total}`,
  },
};

type AccuracyBandCopy = (typeof accuracyBandCopyTables)['en'];

export function accuracyBandCopy(language: string): AccuracyBandCopy {
  return language === 'ar' ? accuracyBandCopyTables.ar : accuracyBandCopyTables.en;
}
