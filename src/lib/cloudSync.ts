import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type { AppState, DayLog, FoodItem } from '../types/dietamacro';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function buildUserProfilePayload(
  uid: string,
  email: string | null,
  displayName: string | null,
  state: AppState
) {
  return stripUndefined({
    uid,
    email: email ?? null,
    displayName: displayName ?? null,
    hasCompletedOnboarding: state.hasCompletedOnboarding,
    theme: state.theme,
    activePresetId: state.activePresetId || 'default',
    targets: state.targets,
    goalPresets: state.goalPresets,
    anamnese: state.anamnese,
    generatedPlan: state.generatedPlan || {},
    fasting: state.fasting,
    updatedAt: new Date().toISOString(),
  });
}

export function buildDayLogPayload(dayLog: DayLog) {
  const payload: Record<string, unknown> = {
    date: dayLog.date,
    activePresetId: dayLog.activePresetId,
    meals: dayLog.meals,
    waterMl: dayLog.waterMl,
    steps: dayLog.steps,
    checklist: dayLog.checklist,
    updatedAt: new Date().toISOString(),
  };
  if (typeof dayLog.weightKg === 'number' && !Number.isNaN(dayLog.weightKg)) {
    payload.weightKg = dayLog.weightKg;
  }
  return stripUndefined(payload);
}

export function buildCustomFoodPayload(food: FoodItem) {
  return stripUndefined({
    ...food,
    source: food.source || 'Custom',
    updatedAt: new Date().toISOString(),
  });
}

/**
 * Called right after a user signs in.
 * - If cloud profile exists: merges cloud profile, days, and custom foods into local state.
 * - If cloud profile does NOT exist (first sign-in): migrates current local guest data to Firestore!
 */
export async function syncUserOnSignIn(
  uid: string,
  email: string | null,
  displayName: string | null,
  localState: AppState
): Promise<{ state: AppState; migrated: boolean }> {
  if (!db) {
    return { state: localState, migrated: false };
  }

  const userRef = doc(db, 'users', uid);
  const userSnap = await getDoc(userRef);

  if (!userSnap.exists()) {
    // Brand-new cloud user who hasn't completed onboarding locally yet:
    // keep clean state and let them complete the mandatory Anamnese first.
    if (!localState.hasCompletedOnboarding) {
      return { state: localState, migrated: false };
    }

    // User already completed onboarding in guest mode: migrate local data to Firestore
    const batch = writeBatch(db);
    batch.set(userRef, buildUserProfilePayload(uid, email, displayName, localState));

    Object.values(localState.days).forEach((dayLog) => {
      const hasContent =
        dayLog.waterMl > 0 ||
        dayLog.steps > 0 ||
        typeof dayLog.weightKg === 'number' ||
        Object.values(dayLog.meals).some((list) => list.length > 0);
      if (hasContent) {
        const dayRef = doc(db!, 'users', uid, 'days', dayLog.date);
        batch.set(dayRef, buildDayLogPayload(dayLog));
      }
    });

    localState.customFoods.forEach((food) => {
      const foodRef = doc(db!, 'users', uid, 'customFoods', food.id);
      batch.set(foodRef, buildCustomFoodPayload(food));
    });

    await batch.commit();
    return { state: localState, migrated: true };
  }

  // Existing cloud user: load profile, days, and customFoods
  const cloudProfile = userSnap.data();
  const [daysSnap, foodsSnap] = await Promise.all([
    getDocs(collection(db, 'users', uid, 'days')),
    getDocs(collection(db, 'users', uid, 'customFoods')),
  ]);

  const mergedDays: Record<string, DayLog> = {};
  // Preserve local-only health snapshots / confidence / adjustments across cloud hydration
  Object.entries(localState.days || {}).forEach(([dateKey, localDay]) => {
    if (localDay.health || localDay.loggingConfidence || localDay.dayAdjustment) {
      mergedDays[dateKey] = localDay;
    }
  });
  daysSnap.forEach((docSnap) => {
    const data = docSnap.data() as DayLog;
    if (data && data.date) {
      const localDay = localState.days?.[data.date];
      mergedDays[data.date] = {
        ...data,
        health: data.health ?? localDay?.health,
        loggingConfidence: data.loggingConfidence ?? localDay?.loggingConfidence,
        dayAdjustment: data.dayAdjustment ?? localDay?.dayAdjustment,
      };
    }
  });

  const cloudFoods: FoodItem[] = [];
  foodsSnap.forEach((docSnap) => {
    cloudFoods.push(docSnap.data() as FoodItem);
  });

  const cloudHasPlan =
    cloudProfile.generatedPlan &&
    typeof cloudProfile.generatedPlan.dailyKcal === 'number' &&
    cloudProfile.generatedPlan.dailyKcal > 0;

  const cloudOnboarded =
    typeof cloudProfile.hasCompletedOnboarding === 'boolean'
      ? cloudProfile.hasCompletedOnboarding
      : Boolean(cloudHasPlan || (cloudProfile.targets?.kcal ?? 0) > 0);

  const mergedState: AppState = {
    ...localState,
    hasCompletedOnboarding: cloudOnboarded,
    theme: cloudProfile.theme || localState.theme,
    activePresetId: cloudProfile.activePresetId || localState.activePresetId,
    targets: cloudProfile.targets ? { ...localState.targets, ...cloudProfile.targets } : localState.targets,
    goalPresets: Array.isArray(cloudProfile.goalPresets)
      ? cloudProfile.goalPresets
      : localState.goalPresets,
    anamnese: cloudProfile.anamnese ? { ...localState.anamnese, ...cloudProfile.anamnese } : localState.anamnese,
    generatedPlan: cloudHasPlan ? cloudProfile.generatedPlan : localState.generatedPlan,
    fasting: cloudProfile.fasting ? { ...localState.fasting, ...cloudProfile.fasting } : localState.fasting,
    days: mergedDays,
    customFoods: cloudFoods,
  };

  return { state: mergedState, migrated: false };
}

export async function saveUserProfileToCloud(
  uid: string,
  email: string | null,
  displayName: string | null,
  state: AppState
): Promise<void> {
  if (!db) return;
  const userRef = doc(db, 'users', uid);
  await setDoc(userRef, buildUserProfilePayload(uid, email, displayName, state), { merge: true });
}

export async function saveDayLogToCloud(uid: string, dayLog: DayLog): Promise<void> {
  if (!db) return;
  const dayRef = doc(db, 'users', uid, 'days', dayLog.date);
  await setDoc(dayRef, buildDayLogPayload(dayLog), { merge: true });
}

export async function saveCustomFoodToCloud(uid: string, food: FoodItem): Promise<void> {
  if (!db) return;
  const foodRef = doc(db, 'users', uid, 'customFoods', food.id);
  await setDoc(foodRef, buildCustomFoodPayload(food), { merge: true });
}

export function subscribeToDayLog(
  uid: string,
  date: string,
  onUpdate: (dayLog: DayLog) => void
): Unsubscribe {
  if (!db) return () => {};
  const dayRef = doc(db, 'users', uid, 'days', date);
  return onSnapshot(dayRef, (snap) => {
    if (snap.exists() && !snap.metadata.hasPendingWrites) {
      onUpdate(snap.data() as DayLog);
    }
  });
}
