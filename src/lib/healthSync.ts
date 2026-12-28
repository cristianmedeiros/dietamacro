import { Capacitor } from '@capacitor/core';
import {
  Health,
  type AuthorizationStatus,
  type HealthDataType,
  type HealthSample,
  type Workout,
} from '@capgo/capacitor-health';
import type {
  DayHealthSnapshot,
  HealthWorkoutSummary,
  SleepStageBreakdown,
  WorkoutCategory,
} from '../types/dietamacro';
import { shiftIsoDate } from './storage';

export const isNativePlatform = Capacitor.isNativePlatform();

export const READ_SCOPES: HealthDataType[] = [
  'steps',
  'weight',
  'bodyFat',
  'calories',
  'totalCalories',
  'workouts',
  'sleep',
  'heartRate',
  'restingHeartRate',
  'heartRateVariability',
];

export const WRITE_SCOPES: HealthDataType[] = [
  'dietaryEnergyConsumed',
  'dietaryProtein',
  'dietaryWater',
  'weight',
];

function localDayBounds(isoDate: string): { startDate: string; endDate: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

/**
 * Window for "last night's sleep" belonging to `isoDate`:
 * from 18:00 the previous evening to 15:00 on `isoDate`.
 */
function sleepNightBounds(isoDate: string): { startDate: string; endDate: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const start = new Date(y, m - 1, d - 1, 18, 0, 0, 0);
  const end = new Date(y, m - 1, d, 15, 0, 0, 0);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

function toLocalIsoDate(timestampIso: string): string {
  const dt = new Date(timestampIso);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function classifyWorkoutCategory(workoutType: string): WorkoutCategory {
  const t = (workoutType || '').toLowerCase();
  if (
    /strength|weight|lift|calisthenics|gymnastics|pilates|core|functional|cross|muscle|resistance|barbell|kettlebell/.test(
      t
    )
  ) {
    return 'strength';
  }
  if (
    /run|walk|cycl|bike|swim|row|elliptical|stair|hik|jog|cardio|treadmill|spin|skating|ski|jump|dance|soccer|football|basketball|tennis/.test(
      t
    )
  ) {
    return 'cardio';
  }
  return 'mixed';
}

function mapWorkout(w: Workout): HealthWorkoutSummary {
  const durationMin = Math.max(1, Math.round((w.duration || 0) / 60));
  return {
    id: w.platformId,
    type: w.workoutType || 'other',
    category: classifyWorkoutCategory(w.workoutType || ''),
    durationMin,
    caloriesKcal:
      typeof w.totalEnergyBurned === 'number' && w.totalEnergyBurned > 0
        ? Math.round(w.totalEnergyBurned)
        : undefined,
    distanceMeters:
      typeof w.totalDistance === 'number' && w.totalDistance > 0
        ? Math.round(w.totalDistance)
        : undefined,
    startDate: w.startDate,
    endDate: w.endDate,
    sourceName: w.sourceName,
  };
}

function summarizeSleepSamples(samples: HealthSample[]): {
  sleepMinutes?: number;
  sleepStages?: SleepStageBreakdown;
} {
  if (!samples.length) return {};

  let deepMinutes = 0;
  let remMinutes = 0;
  let lightMinutes = 0;
  let awakeMinutes = 0;
  let totalAsleepMinutes = 0;
  let hasStages = false;

  for (const s of samples) {
    if (s.stages && s.stages.length > 0) {
      hasStages = true;
      for (const st of s.stages) {
        const mins = Math.max(0, st.durationMinutes || 0);
        if (st.stage === 'deep') {
          deepMinutes += mins;
          totalAsleepMinutes += mins;
        } else if (st.stage === 'rem') {
          remMinutes += mins;
          totalAsleepMinutes += mins;
        } else if (st.stage === 'light' || st.stage === 'asleep') {
          lightMinutes += mins;
          totalAsleepMinutes += mins;
        } else if (st.stage === 'awake') {
          awakeMinutes += mins;
        }
      }
    } else {
      const mins = Math.max(0, s.value || 0);
      if (s.sleepState === 'awake') {
        awakeMinutes += mins;
      } else if (s.sleepState === 'deep') {
        hasStages = true;
        deepMinutes += mins;
        totalAsleepMinutes += mins;
      } else if (s.sleepState === 'rem') {
        hasStages = true;
        remMinutes += mins;
        totalAsleepMinutes += mins;
      } else if (s.sleepState === 'light') {
        hasStages = true;
        lightMinutes += mins;
        totalAsleepMinutes += mins;
      } else if (s.sleepState !== 'inBed') {
        totalAsleepMinutes += mins;
      }
    }
  }

  if (totalAsleepMinutes <= 0) return {};

  return {
    sleepMinutes: Math.round(totalAsleepMinutes),
    sleepStages: hasStages
      ? {
          deepMinutes: Math.round(deepMinutes),
          remMinutes: Math.round(remMinutes),
          lightMinutes: Math.round(lightMinutes),
          awakeMinutes: Math.round(awakeMinutes),
        }
      : undefined,
  };
}

export async function checkHealthAvailability(): Promise<{
  available: boolean;
  platform: string;
  reason?: string;
}> {
  if (!isNativePlatform) {
    return {
      available: false,
      platform: 'web',
      reason: 'Disponível no aplicativo nativo Android (Health Connect) ou iOS (Apple Health).',
    };
  }
  try {
    const res = await Health.isAvailable();
    return {
      available: res.available,
      platform: res.platform || Capacitor.getPlatform(),
      reason: res.reason,
    };
  } catch (err) {
    return {
      available: false,
      platform: Capacitor.getPlatform(),
      reason: err instanceof Error ? err.message : 'Health Connect indisponível.',
    };
  }
}

export async function checkHealthPermissions(): Promise<AuthorizationStatus | null> {
  if (!isNativePlatform) return null;
  try {
    return await Health.checkAuthorization({
      read: [...READ_SCOPES],
      write: [...WRITE_SCOPES],
      requestHistoryAccess: true,
    });
  } catch (err) {
    console.warn('Falha ao verificar permissões Health Connect:', err);
    return null;
  }
}

export async function requestHealthPermissions(): Promise<AuthorizationStatus> {
  return Health.requestAuthorization({
    read: [...READ_SCOPES],
    write: [...WRITE_SCOPES],
    requestHistoryAccess: true,
  });
}

async function safePromise<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.warn('Health Connect query warning:', err);
    return fallback;
  }
}

/**
 * Reads a complete physiological snapshot for a single calendar date (`YYYY-MM-DD`):
 * steps, active/total calories, sleep + stages, RHR, HR, HRV, workouts, weight & body fat.
 */
export async function readHealthDaySnapshot(isoDate: string): Promise<DayHealthSnapshot> {
  const syncedAt = new Date().toISOString();
  if (!isNativePlatform) {
    return { syncedAt, workouts: [] };
  }

  const { startDate, endDate } = localDayBounds(isoDate);
  const sleepBounds = sleepNightBounds(isoDate);

  const [
    stepsAgg,
    activeCalAgg,
    totalCalAgg,
    sleepRes,
    rhrRes,
    hrAgg,
    hrvRes,
    weightRes,
    bodyFatRes,
    workoutsRes,
  ] = await Promise.all([
    safePromise(
      () =>
        Health.queryAggregated({
          dataType: 'steps',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'sum',
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.queryAggregated({
          dataType: 'calories',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'sum',
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.queryAggregated({
          dataType: 'totalCalories',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'sum',
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.readSamples({
          dataType: 'sleep',
          startDate: sleepBounds.startDate,
          endDate: sleepBounds.endDate,
          limit: 50,
          ascending: true,
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.readSamples({
          dataType: 'restingHeartRate',
          startDate,
          endDate,
          limit: 20,
          ascending: false,
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.queryAggregated({
          dataType: 'heartRate',
          startDate,
          endDate,
          bucket: 'day',
          aggregation: 'average',
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.readSamples({
          dataType: 'heartRateVariability',
          startDate: sleepBounds.startDate,
          endDate,
          limit: 30,
          ascending: false,
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.readSamples({
          dataType: 'weight',
          startDate,
          endDate,
          limit: 10,
          ascending: false,
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.readSamples({
          dataType: 'bodyFat',
          startDate,
          endDate,
          limit: 10,
          ascending: false,
        }),
      { samples: [] }
    ),
    safePromise(
      () =>
        Health.queryWorkouts({
          startDate,
          endDate,
          limit: 20,
          ascending: true,
        }),
      { workouts: [] }
    ),
  ]);

  const stepsSum = Math.round(stepsAgg.samples.reduce((sum, s) => sum + (s.value || 0), 0));
  const activeCaloriesKcal = Math.round(
    activeCalAgg.samples.reduce((sum, s) => sum + (s.value || 0), 0)
  );
  const totalCaloriesKcal = Math.round(
    totalCalAgg.samples.reduce((sum, s) => sum + (s.value || 0), 0)
  );

  // Keep only sleep sessions that ended on `isoDate` (or overlapped morning of `isoDate`)
  const nightSleepSamples = sleepRes.samples.filter(
    (s) => toLocalIsoDate(s.endDate) === isoDate || toLocalIsoDate(s.startDate) === isoDate
  );
  const { sleepMinutes, sleepStages } = summarizeSleepSamples(nightSleepSamples);

  const validRhr = rhrRes.samples.filter((s) => s.value > 25 && s.value < 150);
  const restingHeartRateBpm = validRhr.length
    ? Math.round(validRhr.reduce((sum, s) => sum + s.value, 0) / validRhr.length)
    : undefined;

  const avgHeartRateBpm =
    hrAgg.samples.length > 0 && hrAgg.samples[0].value > 25
      ? Math.round(hrAgg.samples[0].value)
      : undefined;

  const validHrv = hrvRes.samples.filter((s) => s.value > 0 && s.value < 300);
  const hrvMs = validHrv.length
    ? Math.round(validHrv.reduce((sum, s) => sum + s.value, 0) / validHrv.length)
    : undefined;

  const latestWeight = weightRes.samples.find((s) => s.value > 20 && s.value < 400);
  const weightKg = latestWeight ? Math.round(latestWeight.value * 10) / 10 : undefined;

  const latestBf = bodyFatRes.samples.find((s) => s.value > 2 && s.value < 75);
  const bodyFatPercent = latestBf ? Math.round(latestBf.value * 10) / 10 : undefined;

  const leanMassKg =
    typeof weightKg === 'number' && typeof bodyFatPercent === 'number'
      ? Math.round(weightKg * (1 - bodyFatPercent / 100) * 10) / 10
      : undefined;

  const workouts = workoutsRes.workouts.map(mapWorkout);

  return {
    syncedAt,
    steps: stepsSum > 0 ? stepsSum : undefined,
    activeCaloriesKcal: activeCaloriesKcal > 0 ? activeCaloriesKcal : undefined,
    totalCaloriesKcal: totalCaloriesKcal > 0 ? totalCaloriesKcal : undefined,
    sleepMinutes,
    sleepStages,
    restingHeartRateBpm,
    avgHeartRateBpm,
    hrvMs,
    weightKg,
    bodyFatPercent,
    leanMassKg,
    workouts,
  };
}

/**
 * Syncs the last `numDays` days (ending on `anchorDate`, inclusive) in parallel batches
 * so EWMA weight, BIA body-fat trend, recovery baselines, and workout history populate immediately.
 */
export async function readHealthHistoryRange(
  anchorDate: string,
  numDays = 14
): Promise<Record<string, DayHealthSnapshot>> {
  if (!isNativePlatform) return {};

  const dates: string[] = [];
  for (let i = 0; i < numDays; i++) {
    dates.push(shiftIsoDate(anchorDate, -i));
  }

  const out: Record<string, DayHealthSnapshot> = {};
  // Batch in groups of 4 to stay gentle on Android Health Connect binder IPC
  for (let i = 0; i < dates.length; i += 4) {
    const chunk = dates.slice(i, i + 4);
    const results = await Promise.all(chunk.map((d) => readHealthDaySnapshot(d)));
    chunk.forEach((d, idx) => {
      out[d] = results[idx];
    });
  }
  return out;
}

/**
 * Backward-compatible summary helper returning today's key metrics + full snapshot.
 */
export async function readHealthDaySummary(isoDate: string): Promise<{
  steps: number;
  weightKg?: number;
  snapshot: DayHealthSnapshot;
}> {
  const snapshot = await readHealthDaySnapshot(isoDate);
  return {
    steps: snapshot.steps ?? 0,
    weightKg: snapshot.weightKg,
    snapshot,
  };
}

export async function writeNutritionToHealth(kcal: number, proteinG: number): Promise<void> {
  if (!isNativePlatform) return;
  const now = new Date().toISOString();
  try {
    if (kcal > 0) {
      await Health.saveSample({
        dataType: 'dietaryEnergyConsumed',
        value: kcal,
        unit: 'kilocalorie',
        startDate: now,
        endDate: now,
      });
    }
    if (proteinG > 0) {
      await Health.saveSample({
        dataType: 'dietaryProtein',
        value: proteinG,
        unit: 'gram',
        startDate: now,
        endDate: now,
      });
    }
  } catch (err) {
    console.warn('Falha ao enviar nutrição para Health Connect:', err);
  }
}

export async function writeWaterToHealth(ml: number): Promise<void> {
  if (!isNativePlatform || ml <= 0) return;
  const now = new Date().toISOString();
  try {
    await Health.saveSample({
      dataType: 'dietaryWater',
      value: Math.round((ml / 1000) * 1000) / 1000,
      unit: 'liter',
      startDate: now,
      endDate: now,
    });
  } catch (err) {
    console.warn('Falha ao enviar água para Health Connect:', err);
  }
}

export async function openHealthConnectSettings(): Promise<void> {
  if (!isNativePlatform) return;
  await Health.openHealthConnectSettings();
}
