import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { ApiError } from '@/services/api-client';
import { profileService } from '@/services/profile-service';
import { emptyProfile, type ProfileForm } from '@/types/profile';

type ProfileContextValue = {
  profile: ProfileForm;
  setProfile: (next: ProfileForm | ((current: ProfileForm) => ProfileForm)) => void;
  status: 'loading' | 'ready' | 'error';
  loadError: unknown;
  saveError: unknown;
  saving: boolean;
  hasSavedProfile: boolean;
  sessionVersion: number;
  reloadProfile: () => Promise<void>;
  saveProfile: () => Promise<boolean>;
  startNewSession: () => Promise<void>;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, updateProfile] = useState<ProfileForm>(emptyProfile);
  const [status, setStatus] = useState<ProfileContextValue['status']>('loading');
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [hasSavedProfile, setHasSavedProfile] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const loading = useRef<Promise<void> | null>(null);
  const savingNow = useRef(false);

  const reloadProfile = useCallback(async () => {
    if (loading.current) return loading.current;
    setStatus('loading');
    setLoadError(null);
    loading.current = (async () => {
      try {
        const restored = await profileService.restore();
        updateProfile(restored ?? { ...emptyProfile });
        setHasSavedProfile(restored !== null);
        setStatus('ready');
      } catch (error) {
        setLoadError(error);
        setStatus('error');
      }
    })();
    try { await loading.current; } finally { loading.current = null; }
  }, []);

  useEffect(() => { void reloadProfile(); }, [reloadProfile]);

  const setProfile = useCallback<ProfileContextValue['setProfile']>((next) => {
    if (savingNow.current) return;
    updateProfile(next);
    setSaveError(null);
  }, []);

  const saveProfile = useCallback(async () => {
    if (savingNow.current || status !== 'ready') return false;
    savingNow.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await profileService.save(profile);
      updateProfile(saved);
      setHasSavedProfile(true);
      return true;
    } catch (error) {
      // Keep every form field intact on network, validation, or storage failure.
      setSaveError(error);
      return false;
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  }, [profile, status]);

  const startNewSession = useCallback(async () => {
    try {
      await profileService.forgetInvalidSession();
      setSessionVersion(version => version + 1);
      setHasSavedProfile(false);
      setLoadError(null);
      setSaveError(null);
      setStatus('ready');
    } catch {
      const error = new ApiError('storage');
      setLoadError(error);
      setSaveError(error);
    }
  }, []);

  const value = useMemo(() => ({ profile, setProfile, status, loadError, saveError, saving,
    hasSavedProfile, sessionVersion, reloadProfile, saveProfile, startNewSession }),
  [profile, setProfile, status, loadError, saveError, saving, hasSavedProfile, sessionVersion, reloadProfile, saveProfile, startNewSession]);

  return <ProfileContext value={value}>{children}</ProfileContext>;
}

export function useProfile() {
  const context = use(ProfileContext);
  if (!context) throw new Error('useProfile, ProfileProvider içinde kullanılmalıdır.');
  return context;
}
