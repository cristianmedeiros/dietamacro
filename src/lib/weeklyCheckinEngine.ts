import type {
  AppState,
  DayLog,
  GoalMode,
  MealSectionId,
} from '../types/dietamacro';
import {
  buildPhysiologyContext,
  formatSleepDuration,
  getDayIntakeSummary,
  GOAL_MODE_META,
  type PhysiologyContext,
} from './physiologyEngine';
import { shiftIsoDate } from './storage';

export interface WeeklyCheckinStats {
  validLoggedDays: number;
  avgKcal: number | null;
  avgProteinG: number | null;
  proteinHitDays: number;
  workoutsCount: number;
  totalWorkoutMinutes: number;
  avgSleepMinutes: number | null;
  avgSteps: number | null;
  weeklyWeightDeltaKg: number | null;
  trendWeightKg: number | null;
  bodyFatDelta30d: number | null;
  leanMassDelta30d: number | null;
  effectiveTdee: number;
  tdeeConfidence: PhysiologyContext['tdee']['confidence'];
}

export interface WeeklyCheckinProposal {
  weekKey: string;
  anchorDate: string;
  goalMode: GoalMode;
  canAutoAdjust: boolean;
  currentTargets: {
    kcal: number;
    p: number;
    c: number;
    f: number;
  };
  proposedTargets: {
    kcal: number;
    p: number;
    c: number;
    f: number;
  };
  deltaKcal: number;
  stats: WeeklyCheckinStats;
  highlights: string[];
  summary: string;
  whyItMoved: string;
  nextWeekFocus: string;
  coachMemoryNote: string;
}

export interface EveningGapStatus {
  missingMainMeals: MealSectionId[];
  remainingKcal: number;
  remainingProteinG: number;
  remainingWaterMl: number;
  remainingSteps: number;
  shouldPrompt: boolean;
}

/**
 * Returns the ISO Monday (`YYYY-MM-DD`) representing the calendar week containing `isoDate`.
 */
export function getWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return shiftIsoDate(isoDate, diffToMonday);
}

export function isSunday(isoDate: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).getDay() === 0;
}

export function hasCompletedWeeklyCheckin(state: AppState, isoDate: string): boolean {
  const weekKey = getWeekKey(isoDate);
  return (state.weeklyCheckins || []).some((r) => r.weekKey === weekKey);
}

export function isWeeklyCheckinDue(state: AppState, isoDate: string): boolean {
  if (hasCompletedWeeklyCheckin(state, isoDate)) return false;
  if (isSunday(isoDate)) return true;

  // Also offer proactively if the user already has >= 5 valid logged days in the last 7 days
  let validDays = 0;
  for (let i = 0; i < 7; i++) {
    const intake = getDayIntakeSummary(state.days[shiftIsoDate(isoDate, -i)], state.targets.kcal || 2000);
    if (intake.confidence !== 'incomplete') validDays += 1;
  }
  return validDays >= 5 && (state.weeklyCheckins || []).length === 0;
}

/**
 * Deterministic 7-day/14-day weekly adaptive baseline review.
 * Computes exact, bounded calorie/macro proposals (4P + 4C + 9F) with safety guardrails.
 */
export function buildWeeklyCheckinProposal(
  state: AppState,
  anchorDate: string
): WeeklyCheckinProposal {
  const weekKey = getWeekKey(anchorDate);
  const physiology = buildPhysiologyContext(state, anchorDate);
  const { goalMode, weightTrend, bodyCompTrend, tdee } = physiology;

  let validLoggedDays = 0;
  let kcalSum = 0;
  let proteinSum = 0;
  let proteinHitDays = 0;
  let workoutsCount = 0;
  let totalWorkoutMinutes = 0;
  let sleepSum = 0;
  let sleepDays = 0;
  let stepsSum = 0;
  let stepsDays = 0;

  const baseP = state.targets.p || 140;

  for (let offset = 0; offset < 7; offset++) {
    const d = shiftIsoDate(anchorDate, -offset);
    const day = state.days[d];
    const intake = getDayIntakeSummary(day, state.targets.kcal || tdee.effectiveTdee);
    if (intake.confidence !== 'incomplete' && intake.kcal > 0) {
      validLoggedDays += 1;
      kcalSum += intake.kcal;
      proteinSum += intake.p;
      if (intake.p >= baseP * 0.9) proteinHitDays += 1;
    }

    const h = day?.health;
    if (h?.workouts?.length) {
      workoutsCount += h.workouts.length;
      totalWorkoutMinutes += h.workouts.reduce((s, w) => s + w.durationMin, 0);
    } else if (day?.checklist?.treino) {
      workoutsCount += 1;
      totalWorkoutMinutes += 45;
    }

    if (h?.sleepMinutes && h.sleepMinutes > 120) {
      sleepSum += h.sleepMinutes;
      sleepDays += 1;
    }

    const st = Math.max(day?.steps || 0, h?.steps || 0);
    if (st > 0) {
      stepsSum += st;
      stepsDays += 1;
    }
  }

  const avgKcal = validLoggedDays > 0 ? Math.round(kcalSum / validLoggedDays) : null;
  const avgProteinG = validLoggedDays > 0 ? Math.round(proteinSum / validLoggedDays) : null;
  const avgSleepMinutes = sleepDays > 0 ? Math.round(sleepSum / sleepDays) : null;
  const avgSteps = stepsDays > 0 ? Math.round(stepsSum / stepsDays) : null;

  const currentKcal =
    Math.round(state.targets.p * 4 + state.targets.c * 4 + state.targets.f * 9) ||
    state.targets.kcal ||
    2000;
  const currentTargets = {
    kcal: currentKcal,
    p: state.targets.p,
    c: state.targets.c,
    f: state.targets.f,
  };

  // Determine bounded adjustment
  const canAutoAdjust = validLoggedDays >= 4 && weightTrend.weeklyDeltaKg !== null;
  let desiredDeltaKcal = 0;
  let nextProtein = currentTargets.p;
  let rationaleType:
    | 'insufficient'
    | 'lean_mass_protect'
    | 'on_track'
    | 'cut_slower'
    | 'cut_faster'
    | 'bulk_slower'
    | 'bulk_faster'
    | 'recomp_drift_up'
    | 'recomp_drift_down' = 'insufficient';

  if (!canAutoAdjust) {
    rationaleType = 'insufficient';
  } else if (bodyCompTrend.leanMassAlert && (goalMode === 'cut' || goalMode === 'recomp')) {
    desiredDeltaKcal = 120;
    const bw = weightTrend.trendWeightKg || state.anamnese.currentWeightKg || 75;
    nextProtein = Math.max(currentTargets.p, Math.round(bw * 2.0));
    rationaleType = 'lean_mass_protect';
  } else if (goalMode === 'cut') {
    if (weightTrend.paceStatus === 'slower_than_target') {
      desiredDeltaKcal = -120;
      rationaleType = 'cut_slower';
    } else if (weightTrend.paceStatus === 'faster_than_target') {
      desiredDeltaKcal = 140;
      rationaleType = 'cut_faster';
    } else {
      rationaleType = 'on_track';
    }
  } else if (goalMode === 'bulk') {
    if (weightTrend.paceStatus === 'slower_than_target') {
      desiredDeltaKcal = 140;
      rationaleType = 'bulk_slower';
    } else if (weightTrend.paceStatus === 'faster_than_target') {
      desiredDeltaKcal = -120;
      rationaleType = 'bulk_faster';
    } else {
      rationaleType = 'on_track';
    }
  } else {
    // recomp or habits
    const delta = weightTrend.weeklyDeltaKg || 0;
    if (delta > 0.25) {
      desiredDeltaKcal = -100;
      rationaleType = 'recomp_drift_up';
    } else if (delta < -0.25) {
      desiredDeltaKcal = 100;
      rationaleType = 'recomp_drift_down';
    } else {
      rationaleType = 'on_track';
    }
  }

  const minSafeKcal = state.anamnese.sex === 'female' ? 1250 : 1500;
  const desiredTotalKcal = Math.max(minSafeKcal, currentTargets.kcal + desiredDeltaKcal);
  const nextFat = currentTargets.f;
  const remainingCarbsKcal = Math.max(200, desiredTotalKcal - nextProtein * 4 - nextFat * 9);
  const nextCarbs = Math.round(remainingCarbsKcal / 4);
  const closedKcal = nextProtein * 4 + nextCarbs * 4 + nextFat * 9;

  const proposedTargets = {
    kcal: closedKcal,
    p: nextProtein,
    c: nextCarbs,
    f: nextFat,
  };
  const actualDeltaKcal = proposedTargets.kcal - currentTargets.kcal;

  const highlights: string[] = [];
  highlights.push(`${validLoggedDays}/7 dias válidos`);
  if (weightTrend.weeklyDeltaKg !== null) {
    const s = weightTrend.weeklyDeltaKg > 0 ? '+' : '';
    highlights.push(`EWMA ${s}${weightTrend.weeklyDeltaKg.toFixed(1)} kg/sem`);
  }
  if (workoutsCount > 0) {
    highlights.push(`${workoutsCount} treino(s) (${totalWorkoutMinutes} min)`);
  }
  if (avgSleepMinutes) {
    highlights.push(`Sono médio ${formatSleepDuration(avgSleepMinutes)}`);
  }

  let summary = '';
  let whyItMoved = '';
  let nextWeekFocus = '';

  switch (rationaleType) {
    case 'insufficient':
      summary = `Semana com ${validLoggedDays}/7 dias completos — mantendo sua base em ${currentTargets.kcal} kcal até acumular mais consistência de dados.`;
      whyItMoved =
        'Para ajustar a base calórica sem ruído, o motor precisa de pelo menos 4 dias válidos e tendência EWMA de peso.';
      nextWeekFocus =
        'Use o registro rápido por voz/texto e o check-in das 20h30 para fechar pelo menos 5 dias completos na próxima semana.';
      break;
    case 'lean_mass_protect':
      summary = `A tendência de massa magra recuou (${bodyCompTrend.leanMassDelta30d?.toFixed(1)} kg). Proposta: +${actualDeltaKcal} kcal e proteína em ${proposedTargets.p}g.`;
      whyItMoved =
        'Déficit agressivo ou proteína abaixo do piso pode acelerar perda de tecido magro; um pequeno alívio calórico protege o músculo.';
      nextWeekFocus =
        'Priorize bater a proteína diária e manter os treinos de força sem aumentar o déficit.';
      break;
    case 'cut_slower':
      summary = `Perda semanal abaixo da faixa alvo (${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem) com boa aderência. Proposta: ajuste suave de ${actualDeltaKcal} kcal.`;
      whyItMoved = `Média consumida de ${avgKcal} kcal vs gasto estimado de ${tdee.effectiveTdee} kcal gerou déficit menor que o planejado.`;
      nextWeekFocus =
        'Mantenha proteína estável e reduza apenas ~30g de carboidrato distribuídos ao longo do dia.';
      break;
    case 'cut_faster':
      summary = `Perda mais rápida que o alvo (${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem). Proposta: +${actualDeltaKcal} kcal para sustentar energia e massa magra.`;
      whyItMoved = `Seu gasto real (${tdee.effectiveTdee} kcal/dia) está maior que o estimado inicialmente.`;
      nextWeekFocus =
        'Adicione o carboidrato extra próximo aos treinos para melhorar rendimento e recuperação.';
      break;
    case 'bulk_slower':
      summary = `Ganho abaixo do ritmo alvo (${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem). Proposta: +${actualDeltaKcal} kcal em carboidratos.`;
      whyItMoved = `Gasto real estimado em ${tdee.effectiveTdee} kcal está absorvendo quase todo o superávit atual.`;
      nextWeekFocus =
        'Concentre o reforço calórico no pós-treino ou lanche da tarde.';
      break;
    case 'bulk_faster':
      summary = `Ganho acima do ritmo limpo (${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem). Proposta: ${actualDeltaKcal} kcal para limitar ganho de gordura.`;
      whyItMoved =
        'Superávit atual está acima do necessário para hipertrofia limpa.';
      nextWeekFocus =
        'Mantenha proteína e treinos pesados, ajustando apenas o excesso de carboidratos em dias de descanso.';
      break;
    case 'recomp_drift_up':
      summary = `Peso em leve subida (+${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem) no modo ${GOAL_MODE_META[goalMode].label}. Proposta: ${actualDeltaKcal} kcal.`;
      whyItMoved = 'Balanço calórico ficou levemente positivo em relação à manutenção real.';
      nextWeekFocus = 'Segure proteína alta e foque nos passos diários.';
      break;
    case 'recomp_drift_down':
      summary = `Peso caindo (${weightTrend.weeklyDeltaKg?.toFixed(1)} kg/sem) no modo ${GOAL_MODE_META[goalMode].label}. Proposta: +${actualDeltaKcal} kcal.`;
      whyItMoved = 'Balanço ficou em déficit maior que o ideal para estabilidade/recomposição.';
      nextWeekFocus = 'Reforce carboidratos ao redor dos treinos de força.';
      break;
    case 'on_track':
    default:
      summary = `Semana no alvo (${weightTrend.weeklyDeltaKg !== null ? `${weightTrend.weeklyDeltaKg > 0 ? '+' : ''}${weightTrend.weeklyDeltaKg.toFixed(1)} kg/sem` : 'estável'}) no modo ${GOAL_MODE_META[goalMode].label}. Nenhuma mudança necessária na base.`;
      whyItMoved = `Consumo médio (${avgKcal ?? currentTargets.kcal} kcal) e gasto real (${tdee.effectiveTdee} kcal) estão bem calibrados.`;
      nextWeekFocus =
        avgSleepMinutes && avgSleepMinutes < 400
          ? `Sono médio ficou em ${formatSleepDuration(avgSleepMinutes)} — ganhar 30–40 min de sono será o maior multiplicador desta semana.`
          : 'Repita o processo da última semana mantendo consistência de proteína e passos.';
      break;
  }

  const coachMemoryNote = `Semana ${weekKey}: ${GOAL_MODE_META[goalMode].shortLabel}, ${validLoggedDays}/7 dias válidos, EWMA ${
    weightTrend.weeklyDeltaKg !== null
      ? `${weightTrend.weeklyDeltaKg > 0 ? '+' : ''}${weightTrend.weeklyDeltaKg.toFixed(1)} kg/sem`
      : 'n/d'
  }, base ${currentTargets.kcal} → ${proposedTargets.kcal} kcal.`;

  return {
    weekKey,
    anchorDate,
    goalMode,
    canAutoAdjust,
    currentTargets,
    proposedTargets,
    deltaKcal: actualDeltaKcal,
    stats: {
      validLoggedDays,
      avgKcal,
      avgProteinG,
      proteinHitDays,
      workoutsCount,
      totalWorkoutMinutes,
      avgSleepMinutes,
      avgSteps,
      weeklyWeightDeltaKg: weightTrend.weeklyDeltaKg,
      trendWeightKg: weightTrend.trendWeightKg,
      bodyFatDelta30d: bodyCompTrend.bodyFatDelta30d,
      leanMassDelta30d: bodyCompTrend.leanMassDelta30d,
      effectiveTdee: tdee.effectiveTdee,
      tdeeConfidence: tdee.confidence,
    },
    highlights,
    summary,
    whyItMoved,
    nextWeekFocus,
    coachMemoryNote,
  };
}

/**
 * Evaluates whether the 10-second Evening Check-in should prompt the user to close missing meals
 * or mark the day as incomplete before sleep.
 */
export function computeEveningGapStatus(
  dayLog: DayLog | undefined,
  physiology: PhysiologyContext,
  hourOfDay: number
): EveningGapStatus {
  const mainMeals: MealSectionId[] = ['breakfast', 'lunch', 'dinner'];
  const missingMainMeals = mainMeals.filter(
    (m) => !dayLog || (dayLog.meals[m] || []).length === 0
  );

  const remainingKcal = Math.max(0, physiology.adaptiveTargets.kcal - physiology.todayIntake.kcal);
  const remainingProteinG = Math.max(
    0,
    Math.round(physiology.adaptiveTargets.p - physiology.todayIntake.p)
  );
  const remainingWaterMl = Math.max(0, physiology.adaptiveTargets.waterMl - (dayLog?.waterMl || 0));
  const effectiveSteps = Math.max(dayLog?.steps || 0, dayLog?.health?.steps || 0);
  const remainingSteps = Math.max(0, physiology.adaptiveTargets.steps - effectiveSteps);

  // Prompt in the evening (>= 19h) if any main meal is missing AND user hasn't explicitly closed/marked confidence
  const explicitlyClosed = dayLog?.loggingConfidence !== undefined;
  const shouldPrompt =
    hourOfDay >= 19 &&
    !explicitlyClosed &&
    (missingMainMeals.length > 0 || physiology.todayIntake.kcal < physiology.adaptiveTargets.kcal * 0.55);

  return {
    missingMainMeals,
    remainingKcal,
    remainingProteinG,
    remainingWaterMl,
    remainingSteps,
    shouldPrompt,
  };
}
