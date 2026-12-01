import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Cloud,
  Cpu,
  Key,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LoggedFoodItem, MealSectionId } from '../types/dietamacro';
import { BRAZILIAN_SAMPLE_PLATES, type SamplePlate } from '../data/brazilianFoods';
import { isBillingApiConfigured, scanMealViaPremiumProxy } from '../lib/billing';
import { trackEvent } from '../lib/analytics';
import { ModalDialog } from './ModalDialog';

interface StagedIngredient {
  id: string;
  name: string;
  baseGrams: number;
  currentGrams: number | '';
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseF: number;
  confidenceNotes: string;
}

interface AiScannerModalProps {
  open: boolean;
  initialMealId: MealSectionId;
  user: User | null;
  isPremium: boolean;
  apiKey: string;
  onUpdateApiKey: (key: string) => void;
  onClose: () => void;
  onCommitItems: (mealId: MealSectionId, items: LoggedFoodItem[]) => void;
}

const MEAL_LABELS: { id: MealSectionId; label: string }[] = [
  { id: 'breakfast', label: 'Café da Manhã' },
  { id: 'lunch', label: 'Almoço' },
  { id: 'snack', label: 'Lanche da Tarde' },
  { id: 'dinner', label: 'Jantar' },
];

declare global {
  interface Window {
    LanguageModel?: {
      availability?: (opts?: unknown) => Promise<string>;
      capabilities?: () => Promise<{ available?: string }>;
      create?: (opts?: unknown) => Promise<{
        prompt: (input: unknown) => Promise<string>;
      }>;
    };
    ai?: {
      languageModel?: Window['LanguageModel'];
    };
  }
}

export const AiScannerModal: React.FC<AiScannerModalProps> = ({
  open,
  initialMealId,
  user,
  isPremium,
  apiKey,
  onUpdateApiKey,
  onClose,
  onCommitItems,
}) => {
  const [targetMeal, setTargetMeal] = useState<MealSectionId>(initialMealId);
  const [enginePref, setEnginePref] = useState<'auto' | 'nano' | 'cloud'>('auto');
  const [nanoStatus, setNanoStatus] = useState({
    supported: false,
    detail: 'Verificando IA local (Gemini Nano) no navegador...',
  });
  const [showKeyDrawer, setShowKeyDrawer] = useState(false);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState('image/jpeg');
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [missingContext, setMissingContext] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastEngine, setLastEngine] = useState<string | null>(null);
  const [summaryNote, setSummaryNote] = useState('');
  const [staged, setStaged] = useState<StagedIngredient[]>([]);

  useEffect(() => {
    async function detectNano() {
      try {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        const lm = window.LanguageModel || window.ai?.languageModel;
        if (!lm) {
          setNanoStatus({
            supported: false,
            detail: isMobile
              ? 'Navegadores móveis não expõem Gemini Nano Vision local. Usando Gemini 2.5 Flash.'
              : 'Prompt API local (Gemini Nano) não ativa neste navegador. Usando Gemini 2.5 Flash.',
          });
          return;
        }
        let status = 'no';
        if (typeof lm.availability === 'function') {
          status = await lm.availability({
            expectedInputs: [{ type: 'image' }, { type: 'text' }],
          });
        } else if (typeof lm.capabilities === 'function') {
          const caps = await lm.capabilities();
          status = caps?.available || 'no';
        }

        if (status === 'available' || status === 'readily' || status === 'after-download') {
          setNanoStatus({
            supported: true,
            detail: `Gemini Nano local detectado (${status}). Inferência direta no dispositivo disponível.`,
          });
        } else {
          setNanoStatus({
            supported: false,
            detail: `Prompt API encontrada, mas visão retornou "${status}". Usando Gemini 2.5 Flash.`,
          });
        }
      } catch {
        setNanoStatus({
          supported: false,
          detail: 'Gemini Nano indisponível. Usando Gemini 2.5 Flash na nuvem.',
        });
      }
    }
    detectNano();
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActiveSampleId(null);
    setAiError(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const MAX = 1024;
        let w = img.width;
        let h = img.height;
        if (w > h && w > MAX) {
          h = Math.round((h * MAX) / w);
          w = MAX;
        } else if (h > MAX) {
          w = Math.round((w * MAX) / h);
          h = MAX;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setImagePreview(dataUrl);
        setImageBase64(dataUrl.split(',')[1]);
        setImageMimeType('image/jpeg');
      };
      img.src = String(ev.target?.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSample = (sample: SamplePlate) => {
    setActiveSampleId(sample.id);
    setImagePreview(sample.imageUrl);
    setMissingContext(sample.defaultHint);
    setAiError(null);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 420;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(img, 0, 0, 640, 420);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
      setImageBase64(jpegUrl.split(',')[1]);
      setImageMimeType('image/jpeg');
    };
    img.src = sample.imageUrl;

    setStaged(
      sample.mockIngredients.map((ing, idx) => ({
        id: `sample-${Date.now()}-${idx}`,
        name: ing.name,
        baseGrams: ing.estimatedGrams,
        currentGrams: ing.estimatedGrams,
        baseKcal: ing.calories,
        baseP: ing.protein,
        baseC: ing.carbs,
        baseF: ing.fat,
        confidenceNotes: ing.confidenceNotes,
      }))
    );
    setSummaryNote(
      'Prato brasileiro de exemplo carregado. Ajuste os pesos em gramas ou clique em "Analisar com IA".'
    );
    setLastEngine('Exemplo BR (Pronto para Gemini 2.5 Flash)');
  };

  const hydrateStaged = (
    list: {
      name?: string;
      estimatedGrams?: number;
      calories?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      confidenceNotes?: string;
    }[],
    note: string | undefined,
    engineLabel: string
  ) => {
    setStaged(
      list.map((item, idx) => {
        const g = Math.max(1, Math.round(Number(item.estimatedGrams) || 100));
        const p = Math.max(0, Math.round((Number(item.protein) || 0) * 10) / 10);
        const c = Math.max(0, Math.round((Number(item.carbs) || 0) * 10) / 10);
        const f = Math.max(0, Math.round((Number(item.fat) || 0) * 10) / 10);
        const kcal =
          Number(item.calories) > 0
            ? Math.round(Number(item.calories))
            : Math.round(p * 4 + c * 4 + f * 9);
        return {
          id: `ai-${Date.now()}-${idx}`,
          name: item.name || `Item ${idx + 1}`,
          baseGrams: g,
          currentGrams: g,
          baseKcal: kcal,
          baseP: p,
          baseC: c,
          baseF: f,
          confidenceNotes: item.confidenceNotes || 'Estimado pela foto',
        };
      })
    );
    setSummaryNote(
      note || 'Ingredientes extraídos! Ajuste as gramas abaixo para corrigir profundidade 2D → 3D.'
    );
    setLastEngine(engineLabel);
    trackEvent('ai_scan_analyzed', {
      engine: engineLabel,
      ingredient_count: list.length,
      had_context_notes: Boolean(missingContext.trim()),
      is_sample: Boolean(activeSampleId),
    });
  };

  const analyzePhoto = async () => {
    if (!imageBase64 && !imagePreview) {
      setAiError('Tire uma foto, envie uma imagem ou carregue um prato de exemplo primeiro.');
      return;
    }

    setIsAnalyzing(true);
    setAiError(null);

    const systemPrompt = `Você é um nutricionista esportivo brasileiro especialista em Tabela TACO e estimativa de porções por foto.
Analise a foto da refeição e as notas de ingredientes ocultos do usuário (azeite, molhos, etc.).
Quebre o prato em um array de ingredientes individuais em português do Brasil, com peso estimado em gramas (alimento pronto/cozido) e macros realistas.`;

    const userPrompt = `Identifique cada alimento neste prato e estime o peso em gramas e macros (calorias, proteínas, carboidratos, gorduras).
${
  missingContext.trim()
    ? `CONTEXTO / INGREDIENTES OCULTOS INFORMADOS PELO USUÁRIO: "${missingContext.trim()}"`
    : 'Nenhum ingrediente oculto informado.'
}`;

    // 1. Try local Gemini Nano
    if ((enginePref === 'auto' || enginePref === 'nano') && nanoStatus.supported) {
      try {
        const lm = window.LanguageModel || window.ai?.languageModel;
        if (lm?.create && imagePreview) {
          const session = await lm.create({
            systemPrompt,
            expectedInputs: [{ type: 'image' }, { type: 'text' }],
          });
          const blob = await (await fetch(imagePreview)).blob();
          const raw = await session.prompt([
            {
              role: 'user',
              content: [
                { type: 'image', value: blob },
                {
                  type: 'text',
                  value: `${userPrompt}\nResponda APENAS JSON válido: {"ingredients":[{"name":"string","estimatedGrams":100,"calories":150,"protein":20,"carbs":10,"fat":5,"confidenceNotes":"string"}],"mealSummaryNote":"string"}`,
                },
              ],
            },
          ]);
          const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
          if (Array.isArray(parsed.ingredients)) {
            hydrateStaged(parsed.ingredients, parsed.mealSummaryNote, 'Gemini Nano Local');
            setIsAnalyzing(false);
            return;
          }
        }
      } catch (err) {
        console.warn('Gemini Nano falhou, usando Gemini 2.5 Flash:', err);
      }
    }

    // 1.5. Managed Gemini Proxy on Cloudflare Worker (no user API key needed!)
    if (isPremium && isBillingApiConfigured && imageBase64) {
      try {
        const idToken = user ? await user.getIdToken() : null;
        const result = await scanMealViaPremiumProxy(idToken, {
          imageBase64,
          imageMimeType,
          missingContext,
        });
        hydrateStaged(
          result.ingredients || [],
          result.mealSummaryNote,
          'DietaMacro IA (Gemini 2.5 Flash)'
        );
        setIsAnalyzing(false);
        return;
      } catch (err) {
        setAiError(
          `Erro ao analisar foto com IA (${err instanceof Error ? err.message : 'tente novamente'}).`
        );
        setIsAnalyzing(false);
        return;
      }
    }

    // 2. Cloud Gemini 2.5 Flash (BYOK fallback)
    if (!apiKey.trim()) {
      if (activeSampleId) {
        const sample = BRAZILIAN_SAMPLE_PLATES.find((s) => s.id === activeSampleId);
        const list = [...(sample?.mockIngredients || [])];
        if (missingContext.trim()) {
          list.push({
            name: `Nota: ${missingContext.trim().slice(0, 42)}`,
            estimatedGrams: 13,
            calories: 115,
            protein: 0,
            carbs: 0,
            fat: 13,
            confidenceNotes: 'Adicionado pela sua observação',
          });
        }
        hydrateStaged(
          list,
          'Modo demonstração (adicione sua chave Gemini gratuita em "Chave API" para analisar fotos reais).',
          'Simulação Local (Sem Chave API)'
        );
        setIsAnalyzing(false);
        return;
      }
      setAiError(
        'Cole sua chave gratuita da API Gemini clicando em "Chave API" acima para analisar fotos reais.'
      );
      setShowKeyDrawer(true);
      setIsAnalyzing(false);
      return;
    }

    try {
      const responseSchema = {
        type: 'OBJECT',
        properties: {
          ingredients: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                estimatedGrams: { type: 'NUMBER' },
                calories: { type: 'NUMBER' },
                protein: { type: 'NUMBER' },
                carbs: { type: 'NUMBER' },
                fat: { type: 'NUMBER' },
                confidenceNotes: { type: 'STRING' },
              },
              required: ['name', 'estimatedGrams', 'calories', 'protein', 'carbs', 'fat'],
            },
          },
          mealSummaryNote: { type: 'STRING' },
        },
        required: ['ingredients'],
      };

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey.trim()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  { text: userPrompt },
                  {
                    inlineData: {
                      mimeType: imageMimeType,
                      data: imageBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
        }
      );

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      const result = await res.json();
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Resposta vazia do Gemini 2.5 Flash.');

      const parsed = JSON.parse(rawText);
      hydrateStaged(parsed.ingredients || [], parsed.mealSummaryNote, 'Gemini 2.5 Flash');
    } catch (err) {
      setAiError(
        `Erro ao consultar Gemini Vision (${err instanceof Error ? err.message : 'Verifique sua chave API'}).`
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const stagedTotals = useMemo(() => {
    return staged.reduce(
      (acc, item) => {
        const ratio = (Number(item.currentGrams) || 0) / (item.baseGrams || 1);
        return {
          kcal: acc.kcal + Math.round(item.baseKcal * ratio),
          p: Math.round((acc.p + item.baseP * ratio) * 10) / 10,
          c: Math.round((acc.c + item.baseC * ratio) * 10) / 10,
          f: Math.round((acc.f + item.baseF * ratio) * 10) / 10,
        };
      },
      { kcal: 0, p: 0, c: 0, f: 0 }
    );
  }, [staged]);

  const handleCommit = () => {
    if (!staged.length) return;
    const items: LoggedFoodItem[] = staged.map((item) => {
      const ratio = (Number(item.currentGrams) || 0) / (item.baseGrams || 1);
      const finalGrams = Math.max(1, Number(item.currentGrams) || 100);
      return {
        id: `ai-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: item.name.trim() || 'Alimento via Foto IA',
        baseQty: finalGrams,
        unit: 'g',
        step: 25,
        baseKcal: Math.round(item.baseKcal * ratio),
        baseP: Math.round(item.baseP * ratio * 10) / 10,
        baseC: Math.round(item.baseC * ratio * 10) / 10,
        baseF: Math.round(item.baseF * ratio * 10) / 10,
        currentQty: finalGrams,
      };
    });
    onCommitItems(targetMeal, items);
    trackEvent('ai_scan_committed', {
      meal: targetMeal,
      ingredient_count: items.length,
      total_kcal: stagedTotals.kcal,
    });
    trackEvent('food_logged', {
      meal: targetMeal,
      source: 'foto_ia',
      item_count: items.length,
    });
    onClose();
  };

  return (
    <ModalDialog open={open} onClose={onClose} labelledBy="ai-scanner-title" maxWidthClass="max-w-4xl">
      {/* Header */}
      <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
            <Camera className="w-4 h-4" />
          </div>
          <div>
            <h2 id="ai-scanner-title" className="text-sm font-bold flex items-center gap-2 flex-wrap">
              <span>Scanner de Prato com IA</span>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Revisão 2D → 3D
              </span>
            </h2>
            <p className="text-[11px] text-slate-400">
              A foto é analisada apenas em memória e descartada — só salvamos os macros em JSON.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isBillingApiConfigured && (
            <button
              type="button"
              onClick={() => setShowKeyDrawer((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
            >
              <Key className="w-3.5 h-3.5 text-amber-400" />
              <span>Chave API</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar scanner"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Engine Bar */}
      <div className="px-5 py-2.5 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2">
          {nanoStatus.supported ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-semibold">
              <Cpu className="w-3.5 h-3.5" />
              <span>Gemini Nano Local</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-semibold">
              <Cloud className="w-3.5 h-3.5" />
              <span>Gemini 2.5 Flash</span>
            </span>
          )}
          <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden md:inline">
            {nanoStatus.detail}
          </span>
        </div>

        <select
          aria-label="Motor de IA"
          value={enginePref}
          onChange={(e) => setEnginePref(e.target.value as typeof enginePref)}
          className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-semibold"
        >
          <option value="auto">Auto (Nano Local → Gemini 2.5 Flash)</option>
          <option value="cloud">Gemini 2.5 Flash (Nuvem)</option>
          <option value="nano" disabled={!nanoStatus.supported}>
            Apenas Gemini Nano {!nanoStatus.supported ? '(Indisponível)' : ''}
          </option>
        </select>
      </div>

      {!isBillingApiConfigured && showKeyDrawer && (
        <div className="px-5 py-3 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="text-xs text-amber-900 dark:text-amber-200">
            <strong>Chave API Gemini (salva só no seu navegador):</strong> obtenha gratuitamente no Google AI Studio.
          </div>
          <div className="flex items-center gap-2">
            <input
              type="password"
              placeholder="AIzaSy..."
              value={apiKey}
              onChange={(e) => onUpdateApiKey(e.target.value)}
              className="w-56 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs border border-amber-300 dark:border-amber-800 rounded-lg"
            />
            <button
              type="button"
              onClick={() => setShowKeyDrawer(false)}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-bold cursor-pointer"
            >
              Salvar
            </button>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-5 overflow-y-auto flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Photo + Context */}
          <div className="lg:col-span-5 space-y-4">
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl bg-slate-50 dark:bg-slate-950/60 p-3 text-center">
              {imagePreview ? (
                <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-16/10 flex items-center justify-center">
                  <img src={imagePreview} alt="Prévia da refeição" className="w-full h-full object-cover" />
                  <label className="absolute bottom-2 right-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Trocar Foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              ) : (
                <label className="py-7 px-4 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40 rounded-xl transition-colors">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mb-2">
                    <Camera className="w-5 h-5" />
                  </div>
                  <span className="text-xs font-bold">Tirar Foto ou Enviar da Galeria</span>
                  <span className="text-[11px] text-slate-500 mt-0.5">
                    Abre a câmera traseira no celular
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Ou teste com um prato brasileiro:
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {BRAZILIAN_SAMPLE_PLATES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSelectSample(sample)}
                    className={`text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                      activeSampleId === sample.id
                        ? 'bg-slate-900 dark:bg-emerald-950/60 text-white border-emerald-500'
                        : 'bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                    }`}
                  >
                    <div className="truncate pr-2">
                      <div className="font-bold truncate">{sample.title}</div>
                      <div className="text-[10px] opacity-75 truncate">{sample.subtitle}</div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
                      Testar
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-2">
              <label htmlFor="ai-missing-notes" className="block text-xs font-bold">
                Ingredientes ocultos / observações (opcional)
              </label>
              <textarea
                id="ai-missing-notes"
                rows={2}
                placeholder="Ex.: 1 col. sopa de azeite na salada, frango grelhado sem pele..."
                value={missingContext}
                onChange={(e) => setMissingContext(e.target.value)}
                className="w-full bg-white dark:bg-slate-900 px-3 py-2 text-xs border border-amber-300 dark:border-amber-800 rounded-lg"
              />
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={analyzePhoto}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analisando prato com Gemini...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {staged.length > 0 ? 'Reanalisar com IA' : 'Analisar Prato com IA'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}
          </div>

          {/* Right: Itemized Staging Table */}
          <div className="lg:col-span-7 flex flex-col justify-between bg-slate-50 dark:bg-slate-950/50 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Ingredientes Detectados ({staged.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Ajuste as gramas — os macros escalam automaticamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setStaged((prev) => [
                      ...prev,
                      {
                        id: `manual-${Date.now()}`,
                        name: missingContext.trim() || 'Azeite / Item Adicional',
                        baseGrams: 100,
                        currentGrams: 100,
                        baseKcal: 150,
                        baseP: 10,
                        baseC: 15,
                        baseF: 5,
                        confidenceNotes: 'Adicionado manualmente',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Item Faltante</span>
                </button>
              </div>

              {summaryNote && (
                <div className="px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-300">{summaryNote}</span>
                  {lastEngine && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 shrink-0">
                      {lastEngine}
                    </span>
                  )}
                </div>
              )}

              {staged.length === 0 ? (
                <div className="py-12 text-center text-slate-400 space-y-2">
                  <Utensils className="w-7 h-7 mx-auto opacity-40" />
                  <p className="text-xs font-semibold">Nenhum ingrediente na revisão</p>
                  <p className="text-[11px]">
                    Envie uma foto ou carregue um prato de exemplo brasileiro à esquerda.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {staged.map((item) => {
                    const ratio = (Number(item.currentGrams) || 0) / (item.baseGrams || 1);
                    const kcal = Math.round(item.baseKcal * ratio);
                    const p = Math.round(item.baseP * ratio * 10) / 10;
                    const c = Math.round(item.baseC * ratio * 10) / 10;
                    const f = Math.round(item.baseF * ratio * 10) / 10;

                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) =>
                              setStaged((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, name: e.target.value } : x))
                              )
                            }
                            className="flex-1 text-xs font-bold bg-transparent border-b border-transparent focus:border-emerald-500 focus:outline-none py-0.5"
                          />
                          <div className="flex items-center gap-1.5">
                            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-2 py-1 border border-slate-200 dark:border-slate-700">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="5"
                                value={item.currentGrams}
                                onChange={(e) =>
                                  setStaged((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id
                                        ? {
                                            ...x,
                                            currentGrams:
                                              e.target.value === ''
                                                ? ''
                                                : Math.max(0, parseFloat(e.target.value)),
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="w-14 text-right bg-transparent text-xs font-extrabold tabular-nums focus:outline-none pr-1"
                              />
                              <span className="text-[11px] text-slate-500">g</span>
                            </div>
                            <button
                              type="button"
                              aria-label="Remover item"
                              onClick={() => setStaged((prev) => prev.filter((x) => x.id !== item.id))}
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums pt-1 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-slate-400 truncate max-w-[200px]">
                            {item.confidenceNotes}
                          </span>
                          <div className="flex items-center gap-2 font-semibold">
                            <span className="font-bold">{kcal} kcal</span>
                            <span className="text-blue-600 dark:text-blue-400">{p}g P</span>
                            <span className="text-amber-600 dark:text-amber-400">{c}g C</span>
                            <span className="text-rose-600 dark:text-rose-400">{f}g G</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs tabular-nums">
                <span className="font-bold text-slate-500">Total:</span>
                <span className="font-extrabold">{stagedTotals.kcal} kcal</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">{stagedTotals.p}g P</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">{stagedTotals.c}g C</span>
                <span className="font-bold text-rose-600 dark:text-rose-400">{stagedTotals.f}g G</span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Refeição destino"
                  value={targetMeal}
                  onChange={(e) => setTargetMeal(e.target.value as MealSectionId)}
                  className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  {MEAL_LABELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={staged.length === 0}
                  onClick={handleCommit}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Registrar ({staged.length})</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
