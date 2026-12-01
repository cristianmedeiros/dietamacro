import type { AppState, DayLog, LoggedFoodItem } from '../types/dietamacro';
import { EMPTY_ANAMNESE } from './nutritionEngine';

const STORAGE_KEY = 'dietamacro_state_v2';

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function formatBrDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

export function formatWeekdayBr(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const today = getTodayIso();
  if (isoDate === today) return 'Hoje';
  if (isoDate === shiftIsoDate(today, -1)) return 'Ontem';
  if (isoDate === shiftIsoDate(today, 1)) return 'Amanhã';
  return dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
}

export function createEmptyDayLog(date: string, activePresetId: string): DayLog {
  return {
    date,
    activePresetId,
    meals: {
      breakfast: [],
      lunch: [],
      snack: [],
      dinner: [],
    },
    waterMl: 0,
    steps: 0,
    checklist: {
      shotMatinal: false,
      creatina: false,
      treino: false,
      aguaMeta: false,
    },
  };
}

export function calcItemMacros(item: LoggedFoodItem) {
  const ratio = (Number(item.currentQty) || 0) / (Number(item.baseQty) || 1);
  return {
    kcal: Math.round(item.baseKcal * ratio),
    p: Math.round(item.baseP * ratio * 10) / 10,
    c: Math.round(item.baseC * ratio * 10) / 10,
    f: Math.round(item.baseF * ratio * 10) / 10,
    fiber: Math.round((item.baseFiber || 0) * ratio * 10) / 10,
    sodium: Math.round((item.baseSodium || 0) * ratio),
  };
}

export function createInitialState(): AppState {
  return {
    version: '1.1.0',
    hasCompletedOnboarding: false,
    theme: 'dark',
    geminiApiKey: '',
    activePresetId: '',
    targets: {
      kcal: 0,
      p: 0,
      c: 0,
      f: 0,
      fiber: 28,
      sodium: 2300,
      waterMl: 2500,
      steps: 8000,
    },
    goalPresets: [],
    anamnese: EMPTY_ANAMNESE,
    generatedPlan: null,
    customFoods: [],
    days: {},
    fasting: {
      isActive: false,
      windowLabel: '16:8',
      targetHours: 16,
      startedAt: null,
      streakCount: 0,
      completedSessions: [],
    },
  };
}

export function clearLocalState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('dietamacro_state_v1');
  } catch (err) {
    console.error('Erro ao limpar estado local:', err);
  }
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const fallback = createInitialState();
    return {
      ...fallback,
      ...parsed,
      hasCompletedOnboarding: Boolean(parsed.hasCompletedOnboarding),
      targets: { ...fallback.targets, ...(parsed.targets || {}) },
      anamnese: { ...fallback.anamnese, ...(parsed.anamnese || {}) },
      fasting: { ...fallback.fasting, ...(parsed.fasting || {}) },
      days: parsed.days || {},
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Erro ao salvar estado local do DietaMacro:', err);
  }
}

/**
 * Import either native DietaMacro JSON OR MacroFlow v1.5 JSON export!
 */
export function parseImportedBackup(
  rawJson: string,
  currentState: AppState
): { state: AppState; summary: string } {
  const parsed = JSON.parse(rawJson);

  // Case 1: Native DietaMacro backup
  if (parsed && parsed.anamnese && parsed.days && parsed.targets) {
    return {
      state: {
        ...currentState,
        ...parsed,
      },
      summary: `Backup DietaMacro restaurado (${Object.keys(parsed.days).length} dias).`,
    };
  }

  // Case 2: MacroFlow v1.5 Export format
  if (parsed && (parsed.userProfile || parsed.userSettings)) {
    const profile = parsed.userProfile || {};
    const settings = parsed.userSettings || {};
    const nextState: AppState = structuredClone(currentState);

    if (typeof profile.height === 'number') nextState.anamnese.heightCm = profile.height;
    if (typeof profile.weight === 'number') nextState.anamnese.currentWeightKg = profile.weight;
    if (typeof profile.goalWeight === 'number') nextState.anamnese.goalWeightKg = profile.goalWeight;
    if (typeof profile.age === 'number') nextState.anamnese.age = profile.age;
    if (profile.gender === 'Male' || profile.gender === 'Female') {
      nextState.anamnese.sex = profile.gender === 'Male' ? 'male' : 'female';
    }

    if (typeof profile.manualCalorieGoal === 'number') {
      nextState.targets.kcal = Math.round(profile.manualCalorieGoal);
    }
    if (typeof settings.customProteinGrams === 'number') {
      nextState.targets.p = Math.round(settings.customProteinGrams);
    }
    if (typeof settings.customCarbsGrams === 'number') {
      nextState.targets.c = Math.round(settings.customCarbsGrams);
    }
    if (typeof settings.customFatGrams === 'number') {
      nextState.targets.f = Math.round(settings.customFatGrams);
    }
    if (typeof settings.fiberTarget === 'number') {
      nextState.targets.fiber = Math.round(settings.fiberTarget);
    }
    if (typeof settings.sodiumTarget === 'number') {
      nextState.targets.sodium = Math.round(settings.sodiumTarget);
    }
    if (typeof settings.waterTarget === 'number') {
      nextState.targets.waterMl = Math.round(settings.waterTarget);
    }
    if (typeof settings.stepsGoal === 'number') {
      nextState.targets.steps = Math.round(settings.stepsGoal);
    }

    return {
      state: nextState,
      summary: `Perfil e metas importados do MacroFlow v${parsed.version || '1.5'} (${nextState.targets.kcal} kcal | ${nextState.targets.p}g P / ${nextState.targets.c}g C / ${nextState.targets.f}g G).`,
    };
  }

  throw new Error('Formato JSON não reconhecido. Use um backup do DietaMacro ou do MacroFlow v1.5.');
}
