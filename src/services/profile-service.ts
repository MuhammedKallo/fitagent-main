import { ApiClient, ApiError, apiClient } from '@/services/api-client';
import { sessionStorage } from '@/services/session-storage';
import type { ProfileForm } from '@/types/profile';
import type { SessionRecord, SessionStorage } from '@/types/profile-api';
import { profileFromDTO, profileToDTO } from '@/utils/profile-dto';

export class ProfileService {
  private session: SessionRecord | null = null;
  private pendingSession: Promise<SessionRecord> | null = null;
  private storageWrites: Promise<unknown> = Promise.resolve();

  private writeSerial<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.storageWrites.catch(() => undefined).then(operation);
    this.storageWrites = next;
    return next;
  }

  constructor(private api: ApiClient, private storage: SessionStorage) {}

  private async storedSession(): Promise<SessionRecord | null> {
    if (this.session) return this.session;
    let raw: string | null;
    try { raw = await this.storage.read(); } catch { throw new ApiError('storage'); }
    if (!raw) return null;
    let value: SessionRecord;
    try {
      value = JSON.parse(raw);
      if (!value || typeof value.baseUrl !== 'string' || typeof value.expiresAt !== 'string' ||
          !/^[A-Za-z0-9_-]{43}$/.test(value.accessToken)) throw new Error();
    } catch { throw new ApiError('invalid_session', 401); }
    if (value.baseUrl !== this.api.url) throw new ApiError('session_server_changed');
    this.session = value;
    return value;
  }

  private async ensureSession(): Promise<SessionRecord> {
    if (this.pendingSession) return this.pendingSession;
    this.pendingSession = (async () => {
      const saved = await this.storedSession();
      if (saved) return saved;
      const baseUrl = this.api.url;
      const response = await this.api.request('/sessions', 'POST') as Record<string, unknown> | null;
      if (!response || typeof response.accessToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(response.accessToken) ||
          typeof response.expiresAt !== 'string' || response.tokenType !== 'bearer') throw new ApiError('invalid_response');
      const record = { baseUrl, accessToken: response.accessToken, expiresAt: response.expiresAt };
      try { await this.storage.write(JSON.stringify(record)); } catch { throw new ApiError('storage'); }
      this.session = record;
      return record;
    })();
    try { return await this.pendingSession; } finally { this.pendingSession = null; }
  }

  async restore(): Promise<ProfileForm | null> {
    const saved = await this.storedSession();
    if (!saved) return null; // Do not create anonymous sessions until the first save.
    try {
      return this.readProfile(await this.api.request('/profile', 'GET', saved.accessToken));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404 && error.code === 'profile_not_found') return null;
      throw error; // Network/auth/server errors are never an empty profile.
    }
  }

  private readProfile(value: unknown): ProfileForm {
    try { return profileFromDTO((value as { profile?: unknown })?.profile); }
    catch { throw new ApiError('invalid_response'); }
  }

  async save(form: ProfileForm): Promise<ProfileForm> {
    const payload = profileToDTO(form);
    const saved = await this.ensureSession();
    return this.readProfile(await this.api.request('/profile', 'PUT', saved.accessToken, payload));
  }

  async deleteProfile(): Promise<void> {
    const saved = await this.storedSession();
    if (!saved) return;
    await this.api.request('/profile', 'DELETE', saved.accessToken);
  }

  async forgetInvalidSession(): Promise<void> {
    // Explicit recovery only; never silently replace an invalid session and lose its owner.
    await this.writeSerial(async () => {
      try { await this.storage.remove(); } catch { throw new ApiError('storage'); }
      this.session = null;
    });
  }

  async getSession(): Promise<SessionRecord | null> {
    const session = await this.storedSession();
    return session ? { ...session } : null;
  }

  async rememberPlan(id: string, owner: SessionRecord): Promise<void> {
    await this.writeSerial(async () => {
      const current = await this.storedSession();
      if (!current || current.accessToken !== owner.accessToken || current.baseUrl !== owner.baseUrl) {
        throw new ApiError('session_changed');
      }
      const next = { ...current, lastPlanId: id };
      try { await this.storage.write(JSON.stringify(next)); } catch { throw new ApiError('storage'); }
      this.session = next;
    });
  }
}

export const profileService = new ProfileService(
  apiClient, sessionStorage,
);
