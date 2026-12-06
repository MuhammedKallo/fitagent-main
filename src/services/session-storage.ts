import type { SessionStorage } from '@/types/profile-api';

const KEY = 'fitagent.session.v1';
// Web demo only: JavaScript-readable localStorage, not native secure storage.
// Storage failures must propagate: never claim a persisted session after a failed write.
export const sessionStorage: SessionStorage = {
  async read() { return globalThis.localStorage.getItem(KEY); },
  async write(value) { globalThis.localStorage.setItem(KEY, value); },
  async remove() { globalThis.localStorage.removeItem(KEY); },
};
