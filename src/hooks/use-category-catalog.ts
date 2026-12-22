import { categoriesForType, categoryLabel, getCategory } from '@/lib/categories';
import { useStoreSelector } from '@/lib/store';
import type { CustomCategory } from '@/lib/types';

const EMPTY: readonly CustomCategory[] = [];

function buildCatalogView(catalog: readonly CustomCategory[]) {
  return {
    catalog,
    getCategory: (id: Parameters<typeof getCategory>[0]) => getCategory(id, catalog),
    categoryLabel: (category: Parameters<typeof categoryLabel>[0], language?: Parameters<typeof categoryLabel>[1]) =>
      categoryLabel(category, language, catalog),
    expenseCategories: categoriesForType('expense', catalog),
    incomeCategories: categoriesForType('income', catalog),
  };
}

// A list mounts a new hook for every row. Share the lookups and picker
// options by immutable catalog identity. Renames and restores replace the
// array, and this cache does not retain a ledger after it is released.
const views = new WeakMap<readonly CustomCategory[], ReturnType<typeof buildCatalogView>>();

export function useCategoryCatalog() {
  const catalog = useStoreSelector(({ state }) => state.customCategories ?? EMPTY);
  let view = views.get(catalog);
  if (!view) {
    view = buildCatalogView(catalog);
    views.set(catalog, view);
  }
  return view;
}
