import * as SecureStore from 'expo-secure-store';
import type { SessionStorage } from '@/types/profile-api';

const KEY = 'fitagent.session.v1';
export const sessionStorage: SessionStorage = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) => SecureStore.setItemAsync(KEY, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED }),
  remove: () => SecureStore.deleteItemAsync(KEY),
};
