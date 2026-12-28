import type { User } from 'firebase/auth';
import type {
  DailyBriefData,
  FoodItem,
  MealSectionId,
  PersonalMemory,
} from '../types/dietamacro';
import { API_BASE_URL } from './billing';
import {
  groundParsedItem,
  normalizePtBr,
  serializeMemoryForPrompt,
  type ParsedCommandFoodItem,
} from './memoryEngine';
import {
  buildDeterministicBrief,
  formatSleepDuration,
  GOAL_MODE_META,
  type PhysiologyContext,
} from './physiologyEngine';
import type { WeeklyCheckinProposal } from './weeklyCheckinEngine';

export interface WeeklyReviewNarrative {
  summary: string;
  whyItMoved: string;
  nextWeekFocus: string;
  coachMemoryNote: string;
  source: 'ai' | 'deterministic';
}

export interface CoachMealSuggestion {
  title: string;
  description: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface UnifiedCommandResult {
  intent: 'log_meal' | 'ask_coach' | 'adjust_day';
  transcript: string;
  confidence: 'high' | 'medium' | 'low';
  confidenceReason?: string;
  mealSection: MealSectionId;
  items: ParsedCommandFoodItem[];
  reply: string;
  suggestions: CoachMealSuggestion[];
  dayAdjustment?: { deltaKcal: number; note: string };
  memoryCandidate?: { kind: 'preference' | 'pattern'; text: string };
  source: 'ai' | 'offline';
}

interface AiBriefResponse {
  headline: string;
  summary: string;
  nextAction: string;
  signals: string[];
}

function serializeContextForAi(ctx: PhysiologyContext, hourOfDay: number) {
  return {
    date: ctx.date,
    hourOfDay,
    goalMode: ctx.goalMode,
    goalLabel: GOAL_MODE_META[ctx.goalMode].label,
    targets: {
      baseKcal: ctx.adaptiveTargets.baseKcal,
      todayKcal: ctx.adaptiveTargets.kcal,
      deltaKcal: ctx.adaptiveTargets.deltaKcal,
      proteinG: ctx.adaptiveTargets.p,
      carbsG: ctx.adaptiveTargets.c,
      fatG: ctx.adaptiveTargets.f,
      waterMl: ctx.adaptiveTargets.waterMl,
      steps: ctx.adaptiveTargets.steps,
      adjustmentReasons: ctx.adaptiveTargets.reasons,
    },
    consumedToday: {
      kcal: ctx.todayIntake.kcal,
      proteinG: ctx.todayIntake.p,
      carbsG: ctx.todayIntake.c,
      fatG: ctx.todayIntake.f,
      fiberG: ctx.todayIntake.fiber,
      mealsLoggedCount: ctx.todayIntake.mealsLoggedCount,
      remainingKcal: Math.max(0, ctx.adaptiveTargets.kcal - ctx.todayIntake.kcal),
      remainingProteinG: Math.max(0, Math.round(ctx.adaptiveTargets.p - ctx.todayIntake.p)),
    },
    healthToday: {
      steps: ctx.todayHealth?.steps ?? null,
      activeCaloriesKcal: ctx.todayHealth?.activeCaloriesKcal ?? null,
      sleepFormatted: formatSleepDuration(ctx.recovery.sleepMinutes),
      sleepMinutes: ctx.recovery.sleepMinutes,
      deepRemPercent: ctx.recovery.deepRemPercent,
      restingHeartRateBpm: ctx.recovery.restingHeartRateBpm,
      baselineRhrBpm: ctx.recovery.baselineRhrBpm,
      hrvMs: ctx.recovery.hrvMs,
      baselineHrvMs: ctx.recovery.baselineHrvMs,
      recoveryScore: ctx.recovery.score,
      recoveryTier: ctx.recovery.tier,
      workouts: (ctx.todayHealth?.workouts || []).map((w) => ({
        type: w.type,
        category: w.category,
        durationMin: w.durationMin,
        caloriesKcal: w.caloriesKcal ?? null,
      })),
    },
    trends: {
      latestScaleWeightKg: ctx.weightTrend.latestScaleWeightKg,
      ewmaWeightKg: ctx.weightTrend.trendWeightKg,
      weeklyWeightDeltaKg: ctx.weightTrend.weeklyDeltaKg,
      paceStatus: ctx.weightTrend.paceStatus,
      waterRetentionFlag: ctx.weightTrend.waterRetentionFlag,
      waterRetentionNote: ctx.weightTrend.waterRetentionNote,
      ewmaBodyFatPercent: ctx.bodyCompTrend.trendBodyFatPercent,
      bodyFatDelta30d: ctx.bodyCompTrend.bodyFatDelta30d,
      ewmaLeanMassKg: ctx.bodyCompTrend.trendLeanMassKg,
      leanMassDelta30d: ctx.bodyCompTrend.leanMassDelta30d,
      leanMassAlert: ctx.bodyCompTrend.leanMassAlert,
      effectiveTdee: ctx.tdee.effectiveTdee,
      tdeeConfidence: ctx.tdee.confidence,
    },
  };
}

async function fetchBriefViaWorker(
  idToken: string | null,
  contextPayload: Record<string, unknown>
): Promise<AiBriefResponse> {
  if (!API_BASE_URL) {
    throw new Error('Worker API não configurada.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;

  const res = await fetch(`${API_BASE_URL}/api/ai/daily-brief`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ context: contextPayload }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Worker HTTP ${res.status}`);
  }
  return data as AiBriefResponse;
}

async function fetchBriefViaDirectGemini(
  apiKey: string,
  contextPayload: Record<string, unknown>
): Promise<AiBriefResponse> {
  const responseSchema = {
    type: 'OBJECT',
    properties: {
      headline: { type: 'STRING' },
      summary: { type: 'STRING' },
      nextAction: { type: 'STRING' },
      signals: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['headline', 'summary', 'nextAction', 'signals'],
  };

  const systemText = [
    'Você é o copiloto nutricional e fisiológico do DietaMacro em português do Brasil.',
    'Tom obrigatório: calmo, objetivo, direto e orientado a dados. Zero culpa, zero bronca, zero frases motivacionais clichês.',
    'Regra absoluta de precisão: NUNCA invente ou recalcule números; use exatamente as métricas determinísticas fornecidas no JSON.',
    'headline: 1 frase curta (máx. 110 caracteres). summary: 1 a 2 frases cruzando sono/recuperação, peso/composição e treino/meta. nextAction: 1 ação concreta imediata. signals: 2 a 4 etiquetas curtas.',
  ].join('\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Gere o briefing diário com base neste contexto fisiológico e alimentar já calculado:\n${JSON.stringify(
                  contextPayload
                )}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.3,
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }
  const result = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Resposta vazia do Gemini.');
  return JSON.parse(rawText) as AiBriefResponse;
}

/**
 * Generates an AI Daily Brief via Cloudflare Worker (primary) or optional BYOK Gemini key,
 * falling back cleanly to the deterministic brief when offline or unconfigured.
 */
export async function generateDailyBrief(
  ctx: PhysiologyContext,
  options: {
    user: User | null;
    apiKey?: string;
    hourOfDay?: number;
  }
): Promise<DailyBriefData> {
  const hourOfDay = options.hourOfDay ?? new Date().getHours();
  const payload = serializeContextForAi(ctx, hourOfDay);

  // 1. Primary: Cloudflare Worker proxy
  if (API_BASE_URL) {
    try {
      const idToken = options.user ? await options.user.getIdToken() : null;
      const ai = await fetchBriefViaWorker(idToken, payload);
      if (ai.headline && ai.nextAction) {
        return {
          date: ctx.date,
          generatedAt: new Date().toISOString(),
          source: 'ai',
          headline: ai.headline,
          summary: ai.summary || '',
          nextAction: ai.nextAction,
          signals: Array.isArray(ai.signals) ? ai.signals.slice(0, 4) : [],
          fingerprint: ctx.fingerprint,
        };
      }
    } catch (err) {
      console.warn('Worker daily-brief fallback:', err);
    }
  }

  // 2. Secondary: Optional local BYOK Gemini key
  if (options.apiKey && options.apiKey.trim().length > 10) {
    try {
      const ai = await fetchBriefViaDirectGemini(options.apiKey.trim(), payload);
      if (ai.headline && ai.nextAction) {
        return {
          date: ctx.date,
          generatedAt: new Date().toISOString(),
          source: 'ai',
          headline: ai.headline,
          summary: ai.summary || '',
          nextAction: ai.nextAction,
          signals: Array.isArray(ai.signals) ? ai.signals.slice(0, 4) : [],
          fingerprint: ctx.fingerprint,
        };
      }
    } catch (err) {
      console.warn('Direct Gemini daily-brief fallback:', err);
    }
  }

  // 3. Deterministic offline fallback
  return buildDeterministicBrief(ctx, hourOfDay);
}

export function inferMealSectionByHour(hour: number): MealSectionId {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 19) return 'snack';
  return 'dinner';
}

function buildOfflineCommandFallback(
  text: string,
  ctx: PhysiologyContext,
  memory: PersonalMemory,
  hourOfDay: number
): UnifiedCommandResult {
  const norm = normalizePtBr(text);
  const mealSection = inferMealSectionByHour(hourOfDay);
  const remKcal = Math.max(0, ctx.adaptiveTargets.kcal - ctx.todayIntake.kcal);
  const remP = Math.max(0, Math.round(ctx.adaptiveTargets.p - ctx.todayIntake.p));

  // Check if user referenced a saved usual meal offline
  const usualMatch = memory.usualMeals.find(
    (u) => norm.length >= 4 && normalizePtBr(u.label).includes(norm)
  );
  if (usualMatch) {
    return {
      intent: 'log_meal',
      transcript: text,
      confidence: 'high',
      confidenceReason: `Correspondência direta com habitual "${usualMatch.label}" (modo offline).`,
      mealSection: usualMatch.mealSection,
      items: usualMatch.items.map((it) => ({
        ...it,
        groundedSource: 'Habitual',
      })),
      reply: `Encontrei sua refeição habitual "${usualMatch.label}" na Memória Pessoal.`,
      suggestions: [],
      source: 'offline',
    };
  }

  // Adjust-day offline intent
  if (/jantar fora|rodizio|churrasco|social|cerveja|festa|aniversario/.test(norm)) {
    return {
      intent: 'adjust_day',
      transcript: text,
      confidence: 'medium',
      mealSection: 'dinner',
      items: [],
      reply:
        'Modo offline: posso adicionar uma margem social de +250 kcal hoje mantendo sua proteína como prioridade.',
      suggestions: [],
      dayAdjustment: { deltaKcal: 250, note: 'Margem para evento social' },
      source: 'offline',
    };
  }

  // Default offline coach suggestion based on remaining macros
  const targetMealKcal = Math.min(remKcal || 450, 550);
  const targetMealP = Math.min(remP || 35, 45);
  return {
    intent: 'ask_coach',
    transcript: text,
    confidence: 'medium',
    mealSection,
    items: [],
    reply: `Sem conexão com a IA agora. Restam ${remKcal} kcal e ${remP}g de proteína hoje — aqui vão opções práticas para encaixar:`,
    suggestions: [
      {
        title: 'Frango grelhado + arroz + legumes',
        description: '150g peito de frango, 120g arroz cozido e salada à vontade',
        kcal: Math.min(430, Math.max(320, targetMealKcal)),
        proteinG: Math.min(46, Math.max(32, targetMealP)),
        carbsG: 36,
        fatG: 7,
      },
      {
        title: 'Omelete proteica + pão integral',
        description: '3 ovos inteiros + 2 claras + 1 fatia de pão integral',
        kcal: 360,
        proteinG: 31,
        carbsG: 18,
        fatG: 17,
      },
      {
        title: 'Iogurte natural + whey + fruta',
        description: '170g iogurte desnatado, 1 scoop whey e 1 banana prata',
        kcal: 295,
        proteinG: 31,
        carbsG: 34,
        fatG: 3,
      },
    ],
    source: 'offline',
  };
}

async function callUnifiedCommandDirectGemini(
  apiKey: string,
  payload: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
    imageBase64?: string;
    imageMimeType?: string;
    context: Record<string, unknown>;
    memory: Record<string, unknown>;
    currentHour: number;
  }
): Promise<Omit<UnifiedCommandResult, 'source'>> {
  const responseSchema = {
    type: 'OBJECT',
    properties: {
      intent: { type: 'STRING', enum: ['log_meal', 'ask_coach', 'adjust_day'] },
      transcript: { type: 'STRING' },
      confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
      confidenceReason: { type: 'STRING' },
      mealSection: { type: 'STRING', enum: ['breakfast', 'lunch', 'snack', 'dinner'] },
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            grams: { type: 'NUMBER' },
            kcal: { type: 'NUMBER' },
            p: { type: 'NUMBER' },
            c: { type: 'NUMBER' },
            f: { type: 'NUMBER' },
            fiber: { type: 'NUMBER' },
            sodium: { type: 'NUMBER' },
            matchedUsualLabel: { type: 'STRING' },
          },
          required: ['name', 'grams', 'kcal', 'p', 'c', 'f'],
        },
      },
      reply: { type: 'STRING' },
      suggestions: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            description: { type: 'STRING' },
            kcal: { type: 'NUMBER' },
            proteinG: { type: 'NUMBER' },
            carbsG: { type: 'NUMBER' },
            fatG: { type: 'NUMBER' },
          },
          required: ['title', 'description', 'kcal', 'proteinG', 'carbsG', 'fatG'],
        },
      },
      dayAdjustment: {
        type: 'OBJECT',
        properties: {
          deltaKcal: { type: 'NUMBER' },
          note: { type: 'STRING' },
        },
        required: ['deltaKcal', 'note'],
      },
      memoryCandidate: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: ['preference', 'pattern'] },
          text: { type: 'STRING' },
        },
        required: ['kind', 'text'],
      },
    },
    required: ['intent', 'transcript', 'confidence', 'mealSection', 'reply'],
  };

  const systemText = [
    'Você é o copiloto nutricional brasileiro do DietaMacro (PT-BR).',
    'Tom obrigatório: calmo, objetivo, direto e orientado a dados. Zero culpa, zero exagero.',
    'Intenções: "log_meal" (registrar comida de áudio/texto/foto), "ask_coach" (sugerir o que comer ou responder dúvida), "adjust_day" (ajustar meta do dia ex: jantar fora).',
    'Use usualMeals da Memória Pessoal quando aplicável. Confidence = "high" quando quantidades são claras ou match com usualMeals; "medium"/"low" quando porções são vagas.',
  ].join('\n');

  const parts: Record<string, unknown>[] = [
    {
      text: [
        `Hora local: ${payload.currentHour}h`,
        `Contexto:\n${JSON.stringify(payload.context)}`,
        `Memória:\n${JSON.stringify(payload.memory)}`,
        payload.text ? `Usuário: "${payload.text}"` : 'Analise o áudio/imagem anexado.',
      ].join('\n\n'),
    },
  ];
  if (payload.audioBase64) {
    parts.push({
      inlineData: { mimeType: payload.audioMimeType || 'audio/webm', data: payload.audioBase64 },
    });
  }
  if (payload.imageBase64) {
    parts.push({
      inlineData: { mimeType: payload.imageMimeType || 'image/jpeg', data: payload.imageBase64 },
    });
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.25,
        },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const result = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error('Resposta vazia do Gemini.');
  return JSON.parse(rawText) as Omit<UnifiedCommandResult, 'source'>;
}

/**
 * Runs a unified multimodal command (voice, text, or image) through Cloudflare Worker (primary)
 * or optional local BYOK key, grounding all parsed foods against Custom/PersonalMemory/TBCA tables.
 */
export async function runUnifiedCommand(params: {
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
  imageBase64?: string;
  imageMimeType?: string;
  ctx: PhysiologyContext;
  memory: PersonalMemory;
  customFoods: FoodItem[];
  tbcaFoods?: FoodItem[];
  user: User | null;
  apiKey?: string;
  hourOfDay?: number;
}): Promise<UnifiedCommandResult> {
  const hourOfDay = params.hourOfDay ?? new Date().getHours();
  const payload = {
    text: params.text,
    audioBase64: params.audioBase64,
    audioMimeType: params.audioMimeType,
    imageBase64: params.imageBase64,
    imageMimeType: params.imageMimeType,
    context: serializeContextForAi(params.ctx, hourOfDay),
    memory: serializeMemoryForPrompt(params.memory),
    currentHour: hourOfDay,
  };

  let raw: Omit<UnifiedCommandResult, 'source'> | null = null;

  // 1. Primary: Cloudflare Worker
  if (API_BASE_URL) {
    try {
      const idToken = params.user ? await params.user.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch(`${API_BASE_URL}/api/ai/command`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        raw = (await res.json()) as Omit<UnifiedCommandResult, 'source'>;
      }
    } catch (err) {
      console.warn('Worker command fallback:', err);
    }
  }

  // 2. Secondary: Optional local BYOK key
  if (!raw && params.apiKey && params.apiKey.trim().length > 10) {
    try {
      raw = await callUnifiedCommandDirectGemini(params.apiKey.trim(), payload);
    } catch (err) {
      console.warn('Direct Gemini command fallback:', err);
    }
  }

  if (!raw) {
    if (params.audioBase64 && !params.text) {
      throw new Error(
        'Não foi possível processar o áudio sem conexão com a IA. Tente novamente ou digite o comando.'
      );
    }
    return buildOfflineCommandFallback(
      params.text || '',
      params.ctx,
      params.memory,
      hourOfDay
    );
  }

  const groundedItems = (raw.items || []).map((item) =>
    groundParsedItem(item, {
      customFoods: params.customFoods,
      tbcaFoods: params.tbcaFoods,
      usualMeals: params.memory.usualMeals,
    })
  );

  return {
    intent: raw.intent || 'ask_coach',
    transcript: raw.transcript || params.text || '',
    confidence: raw.confidence || 'medium',
    confidenceReason: raw.confidenceReason,
    mealSection: raw.mealSection || inferMealSectionByHour(hourOfDay),
    items: groundedItems,
    reply: raw.reply || '',
    suggestions: Array.isArray(raw.suggestions) ? raw.suggestions : [],
    dayAdjustment: raw.dayAdjustment,
    memoryCandidate: raw.memoryCandidate,
    source: 'ai',
  };
}

/**
 * Generates an AI narrative for the Weekly Adaptive Check-in via Worker (primary) or BYOK key,
 * always preserving the exact deterministic numbers from WeeklyCheckinProposal.
 */
export async function generateWeeklyReviewNarrative(
  proposal: WeeklyCheckinProposal,
  options: {
    memory: PersonalMemory;
    user: User | null;
    apiKey?: string;
  }
): Promise<WeeklyReviewNarrative> {
  const payload = {
    proposal: {
      weekKey: proposal.weekKey,
      goalMode: proposal.goalMode,
      goalLabel: GOAL_MODE_META[proposal.goalMode].label,
      canAutoAdjust: proposal.canAutoAdjust,
      currentTargets: proposal.currentTargets,
      proposedTargets: proposal.proposedTargets,
      deltaKcal: proposal.deltaKcal,
      stats: proposal.stats,
    },
    memory: serializeMemoryForPrompt(options.memory),
  };

  if (API_BASE_URL) {
    try {
      const idToken = options.user ? await options.user.getIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch(`${API_BASE_URL}/api/ai/weekly-review`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const ai = (await res.json()) as Omit<WeeklyReviewNarrative, 'source'>;
        if (ai.summary && ai.nextWeekFocus) {
          return { ...ai, source: 'ai' };
        }
      }
    } catch (err) {
      console.warn('Worker weekly-review fallback:', err);
    }
  }

  if (options.apiKey && options.apiKey.trim().length > 10) {
    try {
      const responseSchema = {
        type: 'OBJECT',
        properties: {
          summary: { type: 'STRING' },
          whyItMoved: { type: 'STRING' },
          nextWeekFocus: { type: 'STRING' },
          coachMemoryNote: { type: 'STRING' },
        },
        required: ['summary', 'whyItMoved', 'nextWeekFocus', 'coachMemoryNote'],
      };
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          options.apiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: 'Você é o nutricionista do DietaMacro (PT-BR). Tom calmo, objetivo, orientado a dados, zero culpa. Explique os números determinísticos sem alterá-los.',
                },
              ],
            },
            contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema,
              temperature: 0.3,
            },
          }),
        }
      );
      if (res.ok) {
        const result = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const ai = JSON.parse(rawText) as Omit<WeeklyReviewNarrative, 'source'>;
          if (ai.summary && ai.nextWeekFocus) {
            return { ...ai, source: 'ai' };
          }
        }
      }
    } catch (err) {
      console.warn('Direct Gemini weekly-review fallback:', err);
    }
  }

  return {
    summary: proposal.summary,
    whyItMoved: proposal.whyItMoved,
    nextWeekFocus: proposal.nextWeekFocus,
    coachMemoryNote: proposal.coachMemoryNote,
    source: 'deterministic',
  };
}
