import type {
  FoodItem,
  LoggedFoodItem,
  MealSectionId,
  PersonalMemory,
  UsualMealItem,
  UsualMealMemory,
} from '../types/dietamacro';
import { BRAZILIAN_FOODS } from '../data/brazilianFoods';
import { calcItemMacros } from './storage';

export interface ParsedCommandFoodItem {
  name: string;
  grams: number;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber?: number;
  sodium?: number;
  matchedUsualLabel?: string;
  groundedSource?: 'Personalizado' | 'TBCA' | 'Habitual' | 'IA';
}

const STOP_WORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'com',
  'sem',
  'em',
  'no',
  'na',
  'e',
  'a',
  'o',
  'ao',
  'por',
  'tipo',
  'cru',
  'crua',
  'cozido',
  'cozida',
  'grelhado',
  'grelhada',
]);

export function normalizePtBr(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function significantTokens(text: string): string[] {
  return normalizePtBr(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function tokenMatchScore(query: string, candidate: string): number {
  const qNorm = normalizePtBr(query);
  const cNorm = normalizePtBr(candidate);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1.0;

  const qTokens = significantTokens(query);
  const cTokens = significantTokens(candidate);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  // Every significant token in query must match a token in candidate (exact or prefix >= 4 chars)
  let matched = 0;
  for (const qt of qTokens) {
    const hit = cTokens.some(
      (ct) => ct === qt || (qt.length >= 4 && ct.startsWith(qt)) || (ct.length >= 4 && qt.startsWith(ct))
    );
    if (hit) matched += 1;
  }

  const recall = matched / qTokens.length;
  if (recall < 1) return 0;

  // Penalize overly long / unrelated compound names
  const precision = matched / cTokens.length;
  const score = recall * 0.6 + precision * 0.4;
  return score;
}

/**
 * Grounds an AI-parsed food item against user's Personal Memory usuals, custom foods,
 * built-in Brazilian foods, and optional loaded TBCA table.
 * Only snaps when match confidence is high (>= 0.78) to avoid mis-mapping complex dishes.
 */
export function groundParsedItem(
  item: ParsedCommandFoodItem,
  options: {
    customFoods: FoodItem[];
    tbcaFoods?: FoodItem[];
    usualMeals?: UsualMealMemory[];
  }
): ParsedCommandFoodItem {
  const grams = Math.max(1, Math.round(item.grams || 100));

  // 1. Check Custom Foods (only gram-based items so scaling is exact)
  let bestCustom: { food: FoodItem; score: number } | null = null;
  for (const food of options.customFoods) {
    if (food.unit !== 'g' || food.baseQty <= 0) continue;
    const score = tokenMatchScore(item.name, food.name);
    if (score >= 0.82 && (!bestCustom || score > bestCustom.score)) {
      bestCustom = { food, score };
    }
  }
  if (bestCustom) {
    const ratio = grams / bestCustom.food.baseQty;
    return {
      ...item,
      grams,
      kcal: Math.round(bestCustom.food.kcal * ratio),
      p: Math.round(bestCustom.food.p * ratio * 10) / 10,
      c: Math.round(bestCustom.food.c * ratio * 10) / 10,
      f: Math.round(bestCustom.food.f * ratio * 10) / 10,
      fiber:
        bestCustom.food.fiber !== undefined
          ? Math.round(bestCustom.food.fiber * ratio * 10) / 10
          : item.fiber,
      sodium:
        bestCustom.food.sodium !== undefined
          ? Math.round(bestCustom.food.sodium * ratio)
          : item.sodium,
      groundedSource: 'Personalizado',
    };
  }

  // 2. Check Personal Memory usual meal items (exact name match)
  if (options.usualMeals && options.usualMeals.length > 0) {
    const targetNorm = normalizePtBr(item.name);
    for (const usual of options.usualMeals) {
      const hit = usual.items.find((u) => normalizePtBr(u.name) === targetNorm && u.grams > 0);
      if (hit) {
        const ratio = grams / hit.grams;
        return {
          ...item,
          grams,
          kcal: Math.round(hit.kcal * ratio),
          p: Math.round(hit.p * ratio * 10) / 10,
          c: Math.round(hit.c * ratio * 10) / 10,
          f: Math.round(hit.f * ratio * 10) / 10,
          fiber: hit.fiber !== undefined ? Math.round(hit.fiber * ratio * 10) / 10 : item.fiber,
          sodium: hit.sodium !== undefined ? Math.round(hit.sodium * ratio) : item.sodium,
          groundedSource: 'Habitual',
        };
      }
    }
  }

  // 3. Check curated Brazilian foods + TBCA catalog (gram-based entries)
  const catalog = [...BRAZILIAN_FOODS, ...(options.tbcaFoods || [])];
  let bestTbca: { food: FoodItem; score: number } | null = null;
  for (const food of catalog) {
    if (food.unit !== 'g' || food.baseQty <= 0) continue;
    const score = tokenMatchScore(item.name, food.name);
    if (score >= 0.8 && (!bestTbca || score > bestTbca.score)) {
      bestTbca = { food, score };
    }
  }

  if (bestTbca) {
    const ratio = grams / bestTbca.food.baseQty;
    return {
      ...item,
      grams,
      kcal: Math.round(bestTbca.food.kcal * ratio),
      p: Math.round(bestTbca.food.p * ratio * 10) / 10,
      c: Math.round(bestTbca.food.c * ratio * 10) / 10,
      f: Math.round(bestTbca.food.f * ratio * 10) / 10,
      fiber:
        bestTbca.food.fiber !== undefined
          ? Math.round(bestTbca.food.fiber * ratio * 10) / 10
          : item.fiber,
      sodium:
        bestTbca.food.sodium !== undefined
          ? Math.round(bestTbca.food.sodium * ratio)
          : item.sodium,
      groundedSource: 'TBCA',
    };
  }

  return {
    ...item,
    grams,
    kcal: Math.max(0, Math.round(item.kcal || 0)),
    p: Math.max(0, Math.round((item.p || 0) * 10) / 10),
    c: Math.max(0, Math.round((item.c || 0) * 10) / 10),
    f: Math.max(0, Math.round((item.f || 0) * 10) / 10),
    groundedSource: 'IA',
  };
}

/**
 * Converts a parsed item into a standard LoggedFoodItem compatible with TodayView.
 */
export function parsedItemToLoggedFood(item: ParsedCommandFoodItem): LoggedFoodItem {
  const grams = Math.max(1, Math.round(item.grams || 100));
  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: item.name,
    baseQty: grams,
    unit: 'g',
    step: 25,
    householdMeasure: item.groundedSource
      ? `${grams}g • ${item.groundedSource}`
      : `${grams}g • IA`,
    baseKcal: Math.max(0, Math.round(item.kcal)),
    baseP: Math.max(0, Math.round(item.p * 10) / 10),
    baseC: Math.max(0, Math.round(item.c * 10) / 10),
    baseF: Math.max(0, Math.round(item.f * 10) / 10),
    baseFiber: item.fiber,
    baseSodium: item.sodium,
    currentQty: grams,
    blockTag: item.groundedSource === 'Habitual' ? 'Habitual' : 'Copiloto',
  };
}

function buildMealSignature(mealSection: MealSectionId, items: UsualMealItem[]): string {
  const names = items
    .map((it) => normalizePtBr(it.name))
    .filter(Boolean)
    .sort()
    .join('+');
  return `${mealSection}::${names}`;
}

/**
 * Auto-learns a logged meal into PersonalMemory.usualMeals, deduplicating by signature
 * and keeping the top 25 most frequent/recent entries.
 */
export function learnUsualMeal(
  memory: PersonalMemory,
  mealSection: MealSectionId,
  loggedItems: LoggedFoodItem[],
  explicitLabel?: string
): PersonalMemory {
  if (!loggedItems.length) return memory;

  const usualItems: UsualMealItem[] = loggedItems.map((it) => {
    const m = calcItemMacros(it);
    const grams = it.unit === 'g' ? Math.round(it.currentQty) : Math.round(it.currentQty * 100);
    return {
      name: it.name,
      grams: Math.max(1, grams),
      kcal: m.kcal,
      p: m.p,
      c: m.c,
      f: m.f,
      fiber: m.fiber || undefined,
      sodium: m.sodium || undefined,
    };
  });

  const sig = buildMealSignature(mealSection, usualItems);
  const now = new Date().toISOString();

  const existingIdx = memory.usualMeals.findIndex(
    (u) => buildMealSignature(u.mealSection, u.items) === sig
  );

  let nextUsuals: UsualMealMemory[];
  if (existingIdx >= 0) {
    nextUsuals = memory.usualMeals.map((u, idx) =>
      idx === existingIdx
        ? {
            ...u,
            label: explicitLabel || u.label,
            items: usualItems,
            usageCount: u.usageCount + 1,
            lastUsedAt: now,
          }
        : u
    );
  } else {
    const defaultLabel =
      explicitLabel ||
      usualItems
        .slice(0, 3)
        .map((i) => i.name)
        .join(' + ');
    const created: UsualMealMemory = {
      id: `usual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: defaultLabel.slice(0, 80),
      mealSection,
      items: usualItems,
      usageCount: 1,
      lastUsedAt: now,
    };
    nextUsuals = [created, ...memory.usualMeals];
  }

  // Keep top 25 sorted by frequency, then recency
  nextUsuals.sort((a, b) => {
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return b.lastUsedAt.localeCompare(a.lastUsedAt);
  });

  return {
    ...memory,
    usualMeals: nextUsuals.slice(0, 25),
  };
}

export function addPersonalMemoryLine(
  memory: PersonalMemory,
  kind: 'preference' | 'pattern',
  text: string
): PersonalMemory {
  const cleaned = text.trim();
  if (!cleaned) return memory;
  const norm = normalizePtBr(cleaned);

  if (kind === 'preference') {
    if (memory.preferences.some((p) => normalizePtBr(p) === norm)) return memory;
    return { ...memory, preferences: [cleaned, ...memory.preferences].slice(0, 20) };
  }

  if (memory.patterns.some((p) => normalizePtBr(p) === norm)) return memory;
  return { ...memory, patterns: [cleaned, ...memory.patterns].slice(0, 20) };
}

/**
 * Compact prompt representation of PersonalMemory for Gemini calls.
 */
export function serializeMemoryForPrompt(memory: PersonalMemory) {
  return {
    usualMeals: memory.usualMeals.slice(0, 12).map((u) => ({
      label: u.label,
      mealSection: u.mealSection,
      usageCount: u.usageCount,
      items: u.items.map((it) => ({
        name: it.name,
        grams: it.grams,
        kcal: it.kcal,
        p: it.p,
        c: it.c,
        f: it.f,
      })),
    })),
    preferences: memory.preferences.slice(0, 12),
    patterns: memory.patterns.slice(0, 12),
    recentNotes: memory.coachNotes.slice(0, 5).map((n) => `${n.date}: ${n.text}`),
  };
}
