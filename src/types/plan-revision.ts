import type { WorkoutPlan } from './workout-plan';

export type PlanChange = {
  day: string; field: string; exercise_id: string | null;
  name_tr: string | null; name_en: string | null;
  before: number | string | null; after: number | string | null;
};
export type PlanVersion = {
  plan_id: string; previous_plan_id: string | null; active_plan_id: string | null;
  is_active: boolean; changes: PlanChange[];
};
export type PlanRevision = {
  decision: 'keep' | 'revise'; reason_code: string; plan: WorkoutPlan;
  previous_plan_id: string | null; changes: PlanChange[]; replayed: boolean;
};
