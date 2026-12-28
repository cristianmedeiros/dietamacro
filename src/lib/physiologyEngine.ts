import type {
  AnamneseData,
  AppState,
  DailyBriefData,
  DayAdjustment,
  DayHealthSnapshot,
  DayLog,
  GoalMode,
  LoggingConfidence,
} from '../types/dietamacro';
import { calcItemMacros, shiftIsoDate } from './storage';

export interface DayIntakeSummary {
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber: number;
  sodium: number;
  itemCount: number;
  mealsLoggedCount: number;
  confidence: LoggingConfidence;
}

export interface WeightTrendAnalysis {
  latestScaleWeightKg: number | null;
  trendWeightKg: number | null;
  weeklyDeltaKg: number | null;
  sampleCount: number;
  waterRetentionFlag: boolean;
  waterRetentionNote: string | null;
  paceStatus: 'on_track' | 'faster_than_target' | 'slower_than_target' | 'insufficient_data';
}

export interface BodyCompTrendAnalysis {
  latestBodyFatPercent: number | null;
  trendBodyFatPercent: number | null;
  bodyFatDelta30d: number | null;
  latestLeanMassKg: number | null;
  trendLeanMassKg: number | null;
  leanMassDelta30d: number | null;
  sampleCount: number;
  leanMassAlert: boolean;
}

export interface RecoveryAnalysis {
  score: number | null; // 0..100
  tier: 'high' | 'moderate' | 'low' | 'unknown';
  sleepMinutes: number | null;
  deepRemPercent: number | null;
  restingHeartRateBpm: number | null;
  hrvMs: number | null;
  baselineSleepMinutes: number;
  baselineRhrBpm: number | null;
  baselineHrvMs: number | null;
  factors: string[];
}

export interface AdaptiveTdeeAnalysis {
  baselineTdee: number;
  adaptiveTdee: number | null;
  effectiveTdee: number;
  validIntakeDays: number;
  confidence: 'high' | 'medium' | 'low' | 'baseline_only';
  weightedAvgIntakeKcal: number | null;
}

export interface AdaptiveDailyTargets {
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber: number;
  sodium: number;
  waterMl: number;
  steps: number;
  baseKcal: number;
  deltaKcal: number;
  workoutMinutes: number;
  workoutKcal: number;
  hasStrengthWorkout: boolean;
  hasCardioWorkout: boolean;
  autoFlexApplied: boolean;
  reasons: string[];
}

export interface PhysiologyContext {
  date: string;
  goalMode: GoalMode;
  todayIntake: DayIntakeSummary;
  todayHealth: DayHealthSnapshot | null;
  weightTrend: WeightTrendAnalysis;
  bodyCompTrend: BodyCompTrendAnalysis;
  recovery: RecoveryAnalysis;
  tdee: AdaptiveTdeeAnalysis;
  adaptiveTargets: AdaptiveDailyTargets;
  fingerprint: string;
}

export const GOAL_MODE_META: Record<
  GoalMode,
  {
    label: string;
    shortLabel: string;
    desc: string;
  }
> = {
  cut: {
    label: 'Emagrecimento',
    shortLabel: 'Cut',
    desc: 'Déficit controlado, proteína alta e proteção de massa magra.',
  },
  bulk: {
    label: 'Ganho de Massa',
    shortLabel: 'Bulk',
    desc: 'Superávit limpo priorizando carboidratos nos dias de treino.',
  },
  recomp: {
    label: 'Recomposição',
    shortLabel: 'Recomp',
    desc: 'Mais energia em dias de força, leve déficit em dias de descanso.',
  },
  habits: {
    label: 'Hábitos Saudáveis',
    shortLabel: 'Hábitos',
    desc: 'Piso de proteína, fibras, hidratação, sono e passos sem dieta rígida.',
  },
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatSleepDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '--';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h${String(m).padStart(2, '0')}`;
}

/**
 * Computes total macros and infers logging confidence for a single day.
 */
export function getDayIntakeSummary(
  dayLog: DayLog | undefined,
  referenceKcal: number
): DayIntakeSummary {
  if (!dayLog) {
    return {
      kcal: 0,
      p: 0,
      c: 0,
      f: 0,
      fiber: 0,
      sodium: 0,
      itemCount: 0,
      mealsLoggedCount: 0,
      confidence: 'incomplete',
    };
  }

  let kcal = 0;
  let p = 0;
  let c = 0;
  let f = 0;
  let fiber = 0;
  let sodium = 0;
  let itemCount = 0;
  let mealsLoggedCount = 0;

  (['breakfast', 'lunch', 'snack', 'dinner'] as const).forEach((mealId) => {
    const list = dayLog.meals[mealId] || [];
    if (list.length > 0) mealsLoggedCount += 1;
    for (const item of list) {
      const m = calcItemMacros(item);
      kcal += m.kcal;
      p += m.p;
      c += m.c;
      f += m.f;
      fiber += m.fiber;
      sodium += m.sodium;
      itemCount += 1;
    }
  });

  const floor = Math.max(700, (referenceKcal || 1800) * 0.45);
  let inferredConfidence: LoggingConfidence = 'incomplete';
  if (kcal >= floor && mealsLoggedCount >= 2) {
    inferredConfidence = 'precise';
  } else if (kcal >= floor * 0.75 && mealsLoggedCount >= 1) {
    inferredConfidence = 'estimated';
  }

  return {
    kcal: Math.round(kcal),
    p: round1(p),
    c: round1(c),
    f: round1(f),
    fiber: round1(fiber),
    sodium: Math.round(sodium),
    itemCount,
    mealsLoggedCount,
    confidence: dayLog.loggingConfidence ?? inferredConfidence,
  };
}

/**
 * Estimates baseline Mifflin-St Jeor TDEE when generatedPlan is absent.
 */
export function estimateBaselineTdee(
  anamnese: AnamneseData,
  generatedPlanGet?: number,
  fallbackTargetKcal?: number
): number {
  if (generatedPlanGet && generatedPlanGet > 900) {
    return Math.round(generatedPlanGet);
  }
  if (anamnese.currentWeightKg > 0 && anamnese.heightCm > 0 && anamnese.age > 0) {
    const bmr =
      10 * anamnese.currentWeightKg +
      6.25 * anamnese.heightCm -
      5 * anamnese.age +
      (anamnese.sex === 'male' ? 5 : -161);
    const mult =
      anamnese.workActivity === 'active'
        ? 1.55
        : anamnese.workActivity === 'moderate'
        ? 1.45
        : anamnese.workActivity === 'light'
        ? 1.35
        : 1.25;
    return Math.round(bmr * mult);
  }
  return fallbackTargetKcal && fallbackTargetKcal > 1000 ? Math.round(fallbackTargetKcal * 1.15) : 2100;
}

/**
 * 14-day EWMA weight trend + water retention noise detector.
 */
export function computeWeightTrend(
  days: Record<string, DayLog>,
  anchorDate: string,
  goalMode: GoalMode,
  fallbackWeightKg?: number
): WeightTrendAnalysis {
  const points: { date: string; dayIndex: number; weight: number }[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const d = shiftIsoDate(anchorDate, -offset);
    const day = days[d];
    const w = day?.weightKg ?? day?.health?.weightKg;
    if (typeof w === 'number' && w > 20 && w < 400) {
      points.push({ date: d, dayIndex: 29 - offset, weight: w });
    }
  }

  if (points.length === 0) {
    const fb = fallbackWeightKg && fallbackWeightKg > 20 ? round1(fallbackWeightKg) : null;
    return {
      latestScaleWeightKg: fb,
      trendWeightKg: fb,
      weeklyDeltaKg: null,
      sampleCount: 0,
      waterRetentionFlag: false,
      waterRetentionNote: null,
      paceStatus: 'insufficient_data',
    };
  }

  // EWMA with alpha = 0.25 (~7-day smoothing window)
  const alpha = 0.25;
  const ewmaSeries: { date: string; dayIndex: number; ewma: number; raw: number }[] = [];
  let ewma = points[0].weight;
  for (const pt of points) {
    ewma = alpha * pt.weight + (1 - alpha) * ewma;
    ewmaSeries.push({ date: pt.date, dayIndex: pt.dayIndex, ewma, raw: pt.weight });
  }

  const latest = ewmaSeries[ewmaSeries.length - 1];
  const latestScaleWeightKg = round1(latest.raw);
  const trendWeightKg = round1(latest.ewma);

  // Weekly delta normalized across a 5..14 day window ending at latest
  let weeklyDeltaKg: number | null = null;
  if (ewmaSeries.length >= 3) {
    // Prefer a point ~7..14 days before latest
    const candidate =
      [...ewmaSeries]
        .reverse()
        .find((p) => latest.dayIndex - p.dayIndex >= 6 && latest.dayIndex - p.dayIndex <= 14) ||
      ewmaSeries[0];
    const spanDays = latest.dayIndex - candidate.dayIndex;
    if (spanDays >= 4) {
      weeklyDeltaKg = round1(((latest.ewma - candidate.ewma) / spanDays) * 7);
    }
  }

  // Detect acute water-retention jump (> +0.6 kg above EWMA trend)
  const jumpAboveTrend = round1(latest.raw - latest.ewma);
  let waterRetentionFlag = false;
  let waterRetentionNote: string | null = null;
  if (jumpAboveTrend >= 0.6 && points.length >= 4) {
    waterRetentionFlag = true;
    const prevDay = days[shiftIsoDate(latest.date, -1)];
    const prevIntake = getDayIntakeSummary(prevDay, 2000);
    const todayHealth = days[latest.date]?.health;
    const prevWorkouts = prevDay?.health?.workouts?.length || 0;
    const reasons: string[] = [];
    if (prevIntake.sodium >= 2600) reasons.push('sódio alto ontem');
    if (prevWorkouts > 0) reasons.push('treino recente');
    if (todayHealth?.sleepMinutes && todayHealth.sleepMinutes < 360) reasons.push('sono curto');
    const causeText =
      reasons.length > 0 ? ` (${reasons.join(', ')})` : ' (flutuação hídrica normal)';
    waterRetentionNote = `Balança +${jumpAboveTrend.toFixed(1)} kg acima da tendência EWMA${causeText} — não indica ganho de gordura.`;
  }

  // Evaluate pace status vs goal mode
  let paceStatus: WeightTrendAnalysis['paceStatus'] = 'insufficient_data';
  if (weeklyDeltaKg !== null) {
    const bw = trendWeightKg || 75;
    if (goalMode === 'cut') {
      const minLoss = -bw * 0.0025; // ~ -0.2 kg/wk for 80kg
      const maxLoss = -bw * 0.01; // ~ -0.8 kg/wk for 80kg
      if (weeklyDeltaKg < maxLoss) paceStatus = 'faster_than_target';
      else if (weeklyDeltaKg > minLoss) paceStatus = 'slower_than_target';
      else paceStatus = 'on_track';
    } else if (goalMode === 'bulk') {
      const minGain = bw * 0.0012;
      const maxGain = bw * 0.0045;
      if (weeklyDeltaKg > maxGain) paceStatus = 'faster_than_target';
      else if (weeklyDeltaKg < minGain) paceStatus = 'slower_than_target';
      else paceStatus = 'on_track';
    } else {
      // recomp or habits: stay near weight stability
      if (Math.abs(weeklyDeltaKg) <= 0.25) paceStatus = 'on_track';
      else if (weeklyDeltaKg < -0.25) paceStatus = 'faster_than_target';
      else paceStatus = 'slower_than_target';
    }
  }

  return {
    latestScaleWeightKg,
    trendWeightKg,
    weeklyDeltaKg,
    sampleCount: points.length,
    waterRetentionFlag,
    waterRetentionNote,
    paceStatus,
  };
}

/**
 * 14-30 day heavily smoothed smart-scale body composition trend (guards against daily BIA noise).
 */
export function computeBodyCompTrend(
  days: Record<string, DayLog>,
  anchorDate: string,
  goalMode: GoalMode
): BodyCompTrendAnalysis {
  const points: { date: string; dayIndex: number; bf: number; lean?: number }[] = [];

  for (let offset = 29; offset >= 0; offset--) {
    const d = shiftIsoDate(anchorDate, -offset);
    const day = days[d];
    const bf = day?.health?.bodyFatPercent;
    const w = day?.weightKg ?? day?.health?.weightKg;
    if (typeof bf === 'number' && bf > 2 && bf < 70) {
      const lean =
        day?.health?.leanMassKg ??
        (typeof w === 'number' && w > 20 ? round1(w * (1 - bf / 100)) : undefined);
      points.push({ date: d, dayIndex: 29 - offset, bf, lean });
    }
  }

  if (points.length === 0) {
    return {
      latestBodyFatPercent: null,
      trendBodyFatPercent: null,
      bodyFatDelta30d: null,
      latestLeanMassKg: null,
      trendLeanMassKg: null,
      leanMassDelta30d: null,
      sampleCount: 0,
      leanMassAlert: false,
    };
  }

  // Heavy EWMA smoothing (alpha = 0.15) to filter daily BIA impedance swings
  const alpha = 0.15;
  let bfEwma = points[0].bf;
  let leanEwma = points[0].lean;
  const series: { dayIndex: number; bfEwma: number; leanEwma?: number }[] = [];

  for (const pt of points) {
    bfEwma = alpha * pt.bf + (1 - alpha) * bfEwma;
    if (typeof pt.lean === 'number') {
      leanEwma = typeof leanEwma === 'number' ? alpha * pt.lean + (1 - alpha) * leanEwma : pt.lean;
    }
    series.push({ dayIndex: pt.dayIndex, bfEwma, leanEwma });
  }

  const first = series[0];
  const last = series[series.length - 1];
  const spanDays = last.dayIndex - first.dayIndex;

  let bodyFatDelta30d: number | null = null;
  let leanMassDelta30d: number | null = null;
  if (points.length >= 4 && spanDays >= 7) {
    bodyFatDelta30d = round1(last.bfEwma - first.bfEwma);
    if (typeof last.leanEwma === 'number' && typeof first.leanEwma === 'number') {
      leanMassDelta30d = round1(last.leanEwma - first.leanEwma);
    }
  }

  const leanMassAlert =
    (goalMode === 'cut' || goalMode === 'recomp') &&
    leanMassDelta30d !== null &&
    leanMassDelta30d <= -0.7;

  const latestRaw = points[points.length - 1];

  return {
    latestBodyFatPercent: round1(latestRaw.bf),
    trendBodyFatPercent: round1(last.bfEwma),
    bodyFatDelta30d,
    latestLeanMassKg: typeof latestRaw.lean === 'number' ? round1(latestRaw.lean) : null,
    trendLeanMassKg: typeof last.leanEwma === 'number' ? round1(last.leanEwma) : null,
    leanMassDelta30d,
    sampleCount: points.length,
    leanMassAlert,
  };
}

/**
 * Recovery score (0-100) comparing today's sleep, RHR, and HRV against the user's own 14-day baseline.
 */
export function computeRecoveryStatus(
  days: Record<string, DayLog>,
  anchorDate: string
): RecoveryAnalysis {
  const sleepHistory: number[] = [];
  const rhrHistory: number[] = [];
  const hrvHistory: number[] = [];

  for (let offset = 14; offset >= 1; offset--) {
    const h = days[shiftIsoDate(anchorDate, -offset)]?.health;
    if (!h) continue;
    if (h.sleepMinutes && h.sleepMinutes > 120) sleepHistory.push(h.sleepMinutes);
    if (h.restingHeartRateBpm && h.restingHeartRateBpm > 30) rhrHistory.push(h.restingHeartRateBpm);
    if (h.hrvMs && h.hrvMs > 5) hrvHistory.push(h.hrvMs);
  }

  const avg = (arr: number[]) =>
    arr.length ? arr.reduce((sum, v) => sum + v, 0) / arr.length : null;

  const baselineSleepMinutes = Math.round(avg(sleepHistory) ?? 450);
  const baselineRhrBpm = rhrHistory.length >= 3 ? Math.round(avg(rhrHistory)!) : null;
  const baselineHrvMs = hrvHistory.length >= 3 ? Math.round(avg(hrvHistory)!) : null;

  const today = days[anchorDate]?.health;
  const sleepMinutes = today?.sleepMinutes ?? null;
  const restingHeartRateBpm = today?.restingHeartRateBpm ?? null;
  const hrvMs = today?.hrvMs ?? null;

  let deepRemPercent: number | null = null;
  if (today?.sleepStages && sleepMinutes && sleepMinutes > 0) {
    deepRemPercent = Math.round(
      ((today.sleepStages.deepMinutes + today.sleepStages.remMinutes) / sleepMinutes) * 100
    );
  }

  const components: { weight: number; score: number }[] = [];
  const factors: string[] = [];

  if (sleepMinutes !== null) {
    let sleepScore = 100;
    if (sleepMinutes >= 450) sleepScore = 95;
    else if (sleepMinutes >= 420) sleepScore = 85;
    else if (sleepMinutes >= 390) sleepScore = 74;
    else if (sleepMinutes >= 360) sleepScore = 62;
    else if (sleepMinutes >= 300) sleepScore = 46;
    else sleepScore = 30;

    if (deepRemPercent !== null) {
      if (deepRemPercent >= 38) sleepScore = Math.min(100, sleepScore + 5);
      else if (deepRemPercent < 25) sleepScore = Math.max(25, sleepScore - 6);
    }

    components.push({ weight: 50, score: sleepScore });
    if (sleepMinutes < 375) {
      factors.push(`Sono curto (${formatSleepDuration(sleepMinutes)})`);
    } else if (sleepMinutes >= 435) {
      factors.push(`Sono consistente (${formatSleepDuration(sleepMinutes)})`);
    } else {
      factors.push(`Sono moderado (${formatSleepDuration(sleepMinutes)})`);
    }
  }

  if (hrvMs !== null) {
    let hrvScore = 78;
    if (baselineHrvMs !== null) {
      const ratio = hrvMs / baselineHrvMs;
      if (ratio >= 1.05) {
        hrvScore = 96;
        factors.push(`HRV acima da base (${hrvMs} ms)`);
      } else if (ratio >= 0.92) {
        hrvScore = 82;
      } else if (ratio >= 0.82) {
        hrvScore = 62;
        factors.push(`HRV abaixo da base (${hrvMs} vs ${baselineHrvMs} ms)`);
      } else {
        hrvScore = 40;
        factors.push(`HRV reduzida (${hrvMs} vs ${baselineHrvMs} ms)`);
      }
    } else {
      hrvScore = hrvMs >= 45 ? 82 : hrvMs >= 30 ? 68 : 52;
    }
    components.push({ weight: 30, score: hrvScore });
  }

  if (restingHeartRateBpm !== null) {
    let rhrScore = 80;
    if (baselineRhrBpm !== null) {
      const diff = restingHeartRateBpm - baselineRhrBpm;
      if (diff <= 1) rhrScore = 92;
      else if (diff <= 3) rhrScore = 76;
      else if (diff <= 5) {
        rhrScore = 58;
        factors.push(`FC repouso +${diff} bpm`);
      } else {
        rhrScore = 38;
        factors.push(`FC repouso elevada (+${diff} bpm)`);
      }
    }
    components.push({ weight: 20, score: rhrScore });
  }

  if (components.length === 0) {
    return {
      score: null,
      tier: 'unknown',
      sleepMinutes,
      deepRemPercent,
      restingHeartRateBpm,
      hrvMs,
      baselineSleepMinutes,
      baselineRhrBpm,
      baselineHrvMs,
      factors: [],
    };
  }

  const totalWeight = components.reduce((sum, c) => sum + c.weight, 0);
  const weightedScore = Math.round(
    components.reduce((sum, c) => sum + c.score * c.weight, 0) / totalWeight
  );

  const tier: RecoveryAnalysis['tier'] =
    weightedScore >= 75 ? 'high' : weightedScore >= 55 ? 'moderate' : 'low';

  return {
    score: weightedScore,
    tier,
    sleepMinutes,
    deepRemPercent,
    restingHeartRateBpm,
    hrvMs,
    baselineSleepMinutes,
    baselineRhrBpm,
    baselineHrvMs,
    factors,
  };
}

/**
 * Confidence-weighted adaptive TDEE using rolling intake (precise=1.0, estimated=0.6, incomplete=0.0)
 * crossed against 14-day EWMA weight velocity (7700 kcal/kg).
 */
export function computeAdaptiveTdee(
  days: Record<string, DayLog>,
  anchorDate: string,
  baselineTdee: number,
  weightTrend: WeightTrendAnalysis
): AdaptiveTdeeAnalysis {
  let weightedSum = 0;
  let totalWeight = 0;
  let validIntakeDays = 0;

  for (let offset = 1; offset <= 14; offset++) {
    const d = shiftIsoDate(anchorDate, -offset);
    const intake = getDayIntakeSummary(days[d], baselineTdee);
    const w = intake.confidence === 'precise' ? 1.0 : intake.confidence === 'estimated' ? 0.6 : 0;
    if (w > 0 && intake.kcal > 0) {
      weightedSum += intake.kcal * w;
      totalWeight += w;
      validIntakeDays += 1;
    }
  }

  const weightedAvgIntakeKcal = totalWeight > 0 ? Math.round(weightedSum / totalWeight) : null;

  if (validIntakeDays < 5 || weightedAvgIntakeKcal === null || weightTrend.weeklyDeltaKg === null) {
    return {
      baselineTdee,
      adaptiveTdee: null,
      effectiveTdee: baselineTdee,
      validIntakeDays,
      confidence: 'baseline_only',
      weightedAvgIntakeKcal,
    };
  }

  // Energy balance: intake - TDEE = (weeklyDeltaKg * 7700) / 7 => TDEE = intake - weeklyDeltaKg * 1100
  const rawImpliedTdee = weightedAvgIntakeKcal - weightTrend.weeklyDeltaKg * 1100;
  const clampedImplied = clamp(rawImpliedTdee, baselineTdee * 0.72, baselineTdee * 1.35);

  // Smooth blend toward empirical TDEE as valid days grow from 5 to 14
  const blendWeight = clamp((validIntakeDays - 3) / 11, 0.35, 0.85);
  const adaptiveTdee = Math.round(clampedImplied * blendWeight + baselineTdee * (1 - blendWeight));

  const confidence: AdaptiveTdeeAnalysis['confidence'] =
    validIntakeDays >= 10 && weightTrend.sampleCount >= 7
      ? 'high'
      : validIntakeDays >= 7
      ? 'medium'
      : 'low';

  return {
    baselineTdee,
    adaptiveTdee,
    effectiveTdee: adaptiveTdee,
    validIntakeDays,
    confidence,
    weightedAvgIntakeKcal,
  };
}

/**
 * Daily auto-flex target calculator grounded in Goal Mode + Workouts/Steps + Recovery.
 * Always enforces closed 4P + 4C + 9F macro math.
 */
export function computeAdaptiveDailyTargets(params: {
  baseTargets: AppState['targets'];
  goalMode: GoalMode;
  autoFlexEnabled: boolean;
  todayHealth: DayHealthSnapshot | null;
  todaySteps: number;
  recovery: RecoveryAnalysis;
  tdee: AdaptiveTdeeAnalysis;
  anamnese: AnamneseData;
  dayAdjustment?: DayAdjustment;
}): AdaptiveDailyTargets {
  const {
    baseTargets,
    goalMode,
    autoFlexEnabled,
    todayHealth,
    todaySteps,
    recovery,
    tdee,
    anamnese,
    dayAdjustment,
  } = params;

  const workouts = todayHealth?.workouts || [];
  let workoutMinutes = 0;
  let workoutKcal = 0;
  let hasStrengthWorkout = false;
  let hasCardioWorkout = false;

  for (const w of workouts) {
    workoutMinutes += w.durationMin;
    if (w.category === 'strength') hasStrengthWorkout = true;
    else if (w.category === 'cardio') hasCardioWorkout = true;
    else {
      hasStrengthWorkout = true;
      hasCardioWorkout = true;
    }

    if (w.caloriesKcal && w.caloriesKcal > 0) {
      workoutKcal += w.caloriesKcal;
    } else {
      const rate = w.category === 'cardio' ? 8.0 : w.category === 'strength' ? 5.5 : 6.5;
      workoutKcal += Math.round(w.durationMin * rate);
    }
  }

  const baseClosedKcal = Math.round(baseTargets.p * 4 + baseTargets.c * 4 + baseTargets.f * 9) || baseTargets.kcal;

  if (!autoFlexEnabled || baseClosedKcal <= 0) {
    const manualDelta = dayAdjustment?.deltaKcal || 0;
    const minSafe = anamnese.sex === 'female' ? 1250 : 1500;
    const adjustedCarbs =
      manualDelta !== 0
        ? Math.round(
            Math.max(200, Math.max(minSafe, baseClosedKcal + manualDelta) - baseTargets.p * 4 - baseTargets.f * 9) /
              4
          )
        : baseTargets.c;
    const closed = baseTargets.p * 4 + adjustedCarbs * 4 + baseTargets.f * 9;
    const reasons = [
      ...(autoFlexEnabled ? [] : ['Ajuste diário automático pausado']),
      ...(dayAdjustment
        ? [`${dayAdjustment.deltaKcal >= 0 ? '+' : ''}${dayAdjustment.deltaKcal} kcal (${dayAdjustment.note})`]
        : []),
    ];
    return {
      ...baseTargets,
      kcal: closed,
      c: adjustedCarbs,
      baseKcal: baseClosedKcal,
      deltaKcal: closed - baseClosedKcal,
      workoutMinutes,
      workoutKcal,
      hasStrengthWorkout,
      hasCardioWorkout,
      autoFlexApplied: Boolean(dayAdjustment),
      reasons,
    };
  }

  let deltaKcal = 0;
  let deltaProtein = 0;
  let deltaWaterMl = 0;
  const reasons: string[] = [];

  // 1. Workout & NEAT (steps) flex by Goal Mode
  if (workoutKcal >= 100) {
    let refund = 0;
    if (goalMode === 'cut') {
      refund = Math.min(300, Math.round(workoutKcal * 0.4));
      if (hasStrengthWorkout) deltaProtein += 10;
    } else if (goalMode === 'bulk') {
      refund = Math.min(450, Math.round(workoutKcal * 0.85) + (hasStrengthWorkout ? 80 : 0));
      if (hasStrengthWorkout) deltaProtein += 8;
    } else if (goalMode === 'recomp') {
      refund = hasStrengthWorkout
        ? Math.min(320, Math.round(workoutKcal * 0.65) + 80)
        : Math.min(220, Math.round(workoutKcal * 0.45));
      if (hasStrengthWorkout) deltaProtein += 10;
    } else {
      // habits
      refund = Math.min(300, Math.round(workoutKcal * 0.5));
    }

    if (refund > 0) {
      deltaKcal += refund;
      const wLabel = hasStrengthWorkout && !hasCardioWorkout
        ? 'treino de força'
        : hasCardioWorkout && !hasStrengthWorkout
        ? 'cardio'
        : 'treino';
      reasons.push(`+${refund} kcal (${wLabel} ${workoutMinutes} min)`);
    }

    if (workoutMinutes >= 30) {
      deltaWaterMl += Math.min(1000, Math.round((workoutMinutes / 45) * 400 / 100) * 100);
    }
  } else if (goalMode === 'recomp' && todaySteps > 0 && todaySteps < Math.max(4000, baseTargets.steps * 0.5)) {
    // Light rest-day trim in recomp mode
    deltaKcal -= 100;
    reasons.push('-100 kcal (dia de descanso em recomposição)');
  }

  const effectiveSteps = Math.max(todaySteps || 0, todayHealth?.steps || 0);
  const extraSteps = effectiveSteps - (baseTargets.steps || 8000);
  if (extraSteps >= 3000) {
    const stepBonus = Math.min(140, Math.round((extraSteps / 1000) * 28));
    deltaKcal += stepBonus;
    reasons.push(`+${stepBonus} kcal (${effectiveSteps.toLocaleString('pt-BR')} passos)`);
  }

  // 2. Recovery / Sleep flex
  if (recovery.tier === 'low') {
    if (goalMode === 'cut') {
      // Ease aggressive deficit slightly toward maintenance to protect adherence & curb ghrelin
      const maxRelief = Math.max(0, tdee.effectiveTdee - (baseClosedKcal + deltaKcal) - 100);
      const relief = Math.min(150, maxRelief);
      if (relief >= 50) {
        deltaKcal += relief;
        reasons.push(`+${relief} kcal (recuperação baixa — margem de aderência)`);
      } else {
        reasons.push('Recuperação baixa — priorize proteína e hidratação');
      }
    } else {
      reasons.push('Recuperação baixa — priorize sono e hidratação');
    }
    deltaWaterMl += 250;
  }

  // 2.5 Explicit user/coach day adjustment (e.g. "vou jantar fora hoje")
  if (dayAdjustment && dayAdjustment.deltaKcal !== 0) {
    const clampedAdj = clamp(Math.round(dayAdjustment.deltaKcal), -700, 900);
    deltaKcal += clampedAdj;
    reasons.push(
      `${clampedAdj > 0 ? '+' : ''}${clampedAdj} kcal (${dayAdjustment.note || 'ajuste do dia'})`
    );
  } else if (dayAdjustment && dayAdjustment.note) {
    reasons.push(dayAdjustment.note);
  }

  // 3. Rebalance macros cleanly (4P + 4C + 9F)
  const minSafeKcal = anamnese.sex === 'female' ? 1250 : 1500;
  const nextProtein = Math.max(baseTargets.p, baseTargets.p + deltaProtein);
  const nextFat = baseTargets.f;
  const desiredKcal = Math.max(minSafeKcal, baseClosedKcal + deltaKcal);
  const remainingForCarbs = Math.max(200, desiredKcal - nextProtein * 4 - nextFat * 9);
  const nextCarbs = Math.round(remainingForCarbs / 4);
  const closedKcal = nextProtein * 4 + nextCarbs * 4 + nextFat * 9;

  return {
    ...baseTargets,
    kcal: closedKcal,
    p: nextProtein,
    c: nextCarbs,
    f: nextFat,
    waterMl: baseTargets.waterMl + deltaWaterMl,
    baseKcal: baseClosedKcal,
    deltaKcal: closedKcal - baseClosedKcal,
    workoutMinutes,
    workoutKcal,
    hasStrengthWorkout,
    hasCardioWorkout,
    autoFlexApplied: closedKcal !== baseClosedKcal || reasons.length > 0,
    reasons,
  };
}

/**
 * Computes full deterministic physiology context for `date`.
 */
export function buildPhysiologyContext(state: AppState, date: string): PhysiologyContext {
  const goalMode: GoalMode = state.goalMode || 'cut';
  const dayLog = state.days[date];
  const todayHealth = dayLog?.health ?? null;
  const baselineTdee = estimateBaselineTdee(
    state.anamnese,
    state.generatedPlan?.get,
    state.targets.kcal
  );

  const todayIntake = getDayIntakeSummary(dayLog, state.targets.kcal || baselineTdee);
  const weightTrend = computeWeightTrend(
    state.days,
    date,
    goalMode,
    state.anamnese.currentWeightKg
  );
  const bodyCompTrend = computeBodyCompTrend(state.days, date, goalMode);
  const recovery = computeRecoveryStatus(state.days, date);
  const tdee = computeAdaptiveTdee(state.days, date, baselineTdee, weightTrend);
  const adaptiveTargets = computeAdaptiveDailyTargets({
    baseTargets: state.targets,
    goalMode,
    autoFlexEnabled: state.autoFlexEnabled ?? true,
    todayHealth,
    todaySteps: dayLog?.steps || 0,
    recovery,
    tdee,
    anamnese: state.anamnese,
    dayAdjustment: dayLog?.dayAdjustment,
  });

  // Fingerprint changes only when material physiology or macro milestones change
  const intakeBucket = Math.floor(todayIntake.kcal / 250);
  const fingerprint = [
    date,
    goalMode,
    adaptiveTargets.kcal,
    adaptiveTargets.p,
    recovery.score ?? 'na',
    todayHealth?.sleepMinutes ?? 'na',
    todayHealth?.workouts?.length ?? 0,
    weightTrend.trendWeightKg ?? 'na',
    weightTrend.weeklyDeltaKg ?? 'na',
    bodyCompTrend.trendBodyFatPercent ?? 'na',
    dayLog?.dayAdjustment?.deltaKcal ?? 0,
    intakeBucket,
  ].join('|');

  return {
    date,
    goalMode,
    todayIntake,
    todayHealth,
    weightTrend,
    bodyCompTrend,
    recovery,
    tdee,
    adaptiveTargets,
    fingerprint,
  };
}

/**
 * Calm, objective, data-driven offline daily brief — renders instantly with zero network delay
 * and serves as graceful fallback when AI proxy is offline.
 */
export function buildDeterministicBrief(
  ctx: PhysiologyContext,
  hourOfDay = new Date().getHours()
): DailyBriefData {
  const { adaptiveTargets, todayIntake, recovery, weightTrend, bodyCompTrend, goalMode } = ctx;
  const remainingKcal = Math.max(0, adaptiveTargets.kcal - todayIntake.kcal);
  const remainingProtein = Math.max(0, Math.round(adaptiveTargets.p - todayIntake.p));

  const signals: string[] = [];
  if (recovery.sleepMinutes) {
    signals.push(`Sono ${formatSleepDuration(recovery.sleepMinutes)}`);
  }
  if (recovery.score !== null) {
    signals.push(`Recuperação ${recovery.score}/100`);
  }
  if (weightTrend.weeklyDeltaKg !== null) {
    const sign = weightTrend.weeklyDeltaKg > 0 ? '+' : '';
    signals.push(`Tendência ${sign}${weightTrend.weeklyDeltaKg.toFixed(1)} kg/sem`);
  } else if (weightTrend.trendWeightKg !== null) {
    signals.push(`Peso ${weightTrend.trendWeightKg.toFixed(1)} kg`);
  }
  if (bodyCompTrend.trendBodyFatPercent !== null) {
    signals.push(`BF ${bodyCompTrend.trendBodyFatPercent.toFixed(1)}%`);
  }
  if (adaptiveTargets.workoutMinutes > 0) {
    signals.push(`Treino ${adaptiveTargets.workoutMinutes} min`);
  }

  // Headline
  let headline = `Meta de hoje: ${adaptiveTargets.kcal.toLocaleString('pt-BR')} kcal e ${adaptiveTargets.p}g de proteína.`;
  if (adaptiveTargets.deltaKcal > 0 && adaptiveTargets.workoutMinutes > 0) {
    headline = `Dia de treino (+${adaptiveTargets.deltaKcal} kcal ajustadas): meta em ${adaptiveTargets.kcal.toLocaleString('pt-BR')} kcal.`;
  } else if (recovery.tier === 'low') {
    headline = `Recuperação reduzida (${recovery.score}/100) — foque em consistência e proteína hoje.`;
  } else if (weightTrend.waterRetentionFlag) {
    headline = `Peso estável na tendência (${weightTrend.trendWeightKg} kg); pico na balança é retenção.`;
  } else if (weightTrend.paceStatus === 'on_track' && weightTrend.weeklyDeltaKg !== null) {
    headline = `Ritmo no alvo (${weightTrend.weeklyDeltaKg > 0 ? '+' : ''}${weightTrend.weeklyDeltaKg} kg/sem) no modo ${GOAL_MODE_META[goalMode].label}.`;
  }

  // Summary
  const summaryParts: string[] = [];
  if (weightTrend.waterRetentionNote) {
    summaryParts.push(weightTrend.waterRetentionNote);
  } else if (bodyCompTrend.leanMassAlert) {
    summaryParts.push(
      `Tendência de massa magra caiu ${Math.abs(bodyCompTrend.leanMassDelta30d || 0).toFixed(1)} kg — mantenha proteína no topo e evite cortar mais calorias.`
    );
  } else if (recovery.tier === 'low' && recovery.sleepMinutes) {
    summaryParts.push(
      `Com ${formatSleepDuration(recovery.sleepMinutes)} de sono, a fome tende a aumentar no fim da tarde. Antecipe proteína nas primeiras refeições.`
    );
  } else if (adaptiveTargets.reasons.length > 0) {
    summaryParts.push(`Ajuste automático aplicado: ${adaptiveTargets.reasons.join(' • ')}.`);
  } else {
    summaryParts.push(
      `Plano calibrado para ${GOAL_MODE_META[goalMode].label.toLowerCase()} com gasto estimado de ${ctx.tdee.effectiveTdee.toLocaleString('pt-BR')} kcal/dia.`
    );
  }

  // Next Action
  let nextAction = '';
  if (todayIntake.kcal === 0) {
    const firstProtein = Math.round(adaptiveTargets.p * 0.25);
    nextAction = `Comece o dia garantindo ~${firstProtein}g de proteína na primeira refeição e 500 ml de água.`;
  } else if (hourOfDay < 15 && todayIntake.p < adaptiveTargets.p * 0.45) {
    nextAction = `Priorize ~${Math.min(remainingProtein, 45)}g de proteína até o almoço para não acumular tudo à noite.`;
  } else if (remainingProtein >= 35 && remainingKcal >= 300) {
    nextAction = `Restam ${remainingKcal} kcal e ${remainingProtein}g de proteína — monte a próxima refeição em torno de uma fonte magra.`;
  } else if (remainingKcal <= 150 && todayIntake.kcal > 0) {
    nextAction = `Você está próximo de fechar a meta de hoje (${todayIntake.kcal}/${adaptiveTargets.kcal} kcal). Priorize água e finalize o registro.`;
  } else {
    nextAction = `Restam ${remainingKcal} kcal e ${remainingProtein}g de proteína para fechar o dia dentro da meta.`;
  }

  return {
    date: ctx.date,
    generatedAt: new Date().toISOString(),
    source: 'deterministic',
    headline,
    summary: summaryParts.join(' '),
    nextAction,
    signals,
    fingerprint: ctx.fingerprint,
  };
}
