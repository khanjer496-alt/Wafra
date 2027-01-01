/**
 * The parts of `react-native` the pure-logic modules touch, and nothing else.
 *
 * `Platform.OS` is deliberately writable: the relay is iOS-only and the SMS
 * scan is Android-only, so a test that cannot move between platforms cannot
 * assert either gate. Set it, run, and set it back.
 */
// `Version` is a current iPhone's: Pro is only sold where automatic capture can
// run (iOS 16 or later), so a test of an older iPhone sets it, like `OS`.
export const Platform: { OS: 'ios' | 'android' | 'web'; Version: string | number } = { OS: 'ios', Version: '27.0' };

// Scheduling tests can switch lifecycle state without replacing scanner logic.
export const Keyboard = { isVisible: (): boolean => false };

export const AppState: {
  currentState: 'active' | 'background' | 'inactive' | null;
  addEventListener: (
    _event: 'change',
    _listener: (state: 'active' | 'background' | 'inactive' | null) => void,
  ) => { remove(): void };
} = {
  currentState: 'active',
  addEventListener: () => ({ remove() {} }),
};

export const Linking = {
  async openSettings(): Promise<void> {},
};

export const PermissionsAndroid = {
  PERMISSIONS: { READ_SMS: 'android.permission.READ_SMS', RECEIVE_SMS: 'android.permission.RECEIVE_SMS' },
  RESULTS: { GRANTED: 'granted', DENIED: 'denied' },
  async check(_permission: string): Promise<boolean> {
    return false;
  },
  async request(_permission: string): Promise<string> {
    return 'denied';
  },
  async requestMultiple(permissions: string[]): Promise<Record<string, string>> {
    return Object.fromEntries(permissions.map((p) => [p, 'denied']));
  },
};

export const Alert = {
  alert(_title: string, _body: string, _buttons: { text: string; style?: string; onPress: () => void }[],
    options?: { cancelable: boolean; onDismiss: () => void }) { options?.onDismiss(); },
};
