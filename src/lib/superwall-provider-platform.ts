// Only used by expo-superwall's provider. Wafra has no SDK deep-link flows.
export { Platform } from 'react-native';

export const Linking = {
  getInitialURL: async () => null,
  addEventListener: () => ({ remove() {} }),
};
