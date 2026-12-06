import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiClient } from '@/services/api-client';
import { PlanService } from '@/services/plan-service';
import { profileService } from '@/services/profile-service';
import { WorkoutService } from '@/services/workout-service';
import type { WorkoutPlan } from '@/types/workout-plan';

type PlanContextValue = {
  service: PlanService;
  workouts: WorkoutService;
  generating: boolean;
  generationError: unknown;
  persistenceWarning: string | null;
  generate: (mode: 'rule_based' | 'groq') => Promise<WorkoutPlan | null>;
};
const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const [service] = useState(() => new PlanService(apiClient, profileService));
  const [workouts] = useState(() => new WorkoutService(apiClient, profileService));
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<unknown>(null);
  const [persistenceWarning, setPersistenceWarning] = useState<string | null>(null);
  const active = useRef(true);
  const busy = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const generate = useCallback(async (mode: 'rule_based' | 'groq') => {
    if (busy.current) return null;
    busy.current = true;
    setGenerating(true);
    setGenerationError(null);
    try {
      const result = await service.generate(mode);
      if (!active.current) return null;
      setPersistenceWarning(result.referenceSaved ? null : result.plan.id);
      return result.plan;
    } catch (error) {
      if (active.current) setGenerationError(error);
      return null;
    } finally {
      busy.current = false;
      if (active.current) setGenerating(false);
    }
  }, [service]);
  const value = useMemo(() => ({ service, workouts, generating, generationError, persistenceWarning, generate }),
    [service, workouts, generating, generationError, persistenceWarning, generate]);
  return <PlanContext value={value}>{children}</PlanContext>;
}

export function usePlan() {
  const value = use(PlanContext);
  if (!value) throw new Error('usePlan requires PlanProvider');
  return value;
}
