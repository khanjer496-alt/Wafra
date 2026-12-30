import React from 'react';

import { AppCrashGuard } from '@/components/app-error-boundary';
import RootLayout from '@/components/app-root-layout';

/** The whole app, inside the guard that shows a restart screen when a screen throws while rendering. */
export default function GuardedRootLayout() {
  return (
    <AppCrashGuard>
      <RootLayout />
    </AppCrashGuard>
  );
}
