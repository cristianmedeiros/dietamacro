import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Loader2,
  Mic,
  Plus,
  Send,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  DayAdjustment,
  FoodItem,
  LoggedFoodItem,
  LoggingConfidence,
  MealSectionId,
  PersonalMemory,
} from '../types/dietamacro';
import {
  isAudioRecordingSupported,
  startAudioRecording,
  type AudioRecordingHandle,
} from '../lib/audioRecorder';
import {
  inferMealSectionByHour,
  runUnifiedCommand,
  type CoachMealSuggestion,
  type UnifiedCommandResult,
} from '../lib/coachApi';
import {
  parsedItemToLoggedFood,
  type ParsedCommandFoodItem,
} from '../lib/memoryEngine';
import type { PhysiologyContext } from '../lib/physiologyEngine';
import { loadTbcaFoods } from '../lib/tbcaLoader';
import { trackEvent } from '../lib/analytics';

interface UnifiedCommandBarProps {
  physiology: PhysiologyContext;
  memory: PersonalMemory;
  customFoods: FoodItem[];
  user: User | null;
  apiKey: string;
  onOpenScanner: (mealId: MealSectionId) => void;
  onCommitLoggedItems: (
    mealId: MealSectionId,
    items: LoggedFoodItem[],
    confidenceHint: LoggingConfidence
  ) => void;
  onUndoLoggedItems: (mealId: MealSectionId, itemIds: string[]) => void;
  onApplyDayAdjustment: (adj: DayAdjustment) => void;
  onSaveMemoryCandidate: (kind: 'preference' | 'pattern', text: string) => void;
}

interface ReviewItem extends ParsedCommandFoodItem {
  _key: string;
  baseGrams: number;
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseF: number;
}

const MEAL_LABELS: Record<MealSectionId, string> = {
  breakfast: 'Café',
  lunch: 'Almoço',
  snack: 'Lanche',
  dinner: 'Jantar',
};

const MEAL_OPTIONS: MealSectionId[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export const UnifiedCommandBar: React.FC<UnifiedCommandBarProps> = ({
  physiology,
  memory,
  customFoods,
  user,
  apiKey,
  onOpenScanner,
  onCommitLoggedItems,
  onUndoLoggedItems,
  onApplyDayAdjustment,
  onSaveMemoryCandidate,
}) => {
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active interaction state
  const [result, setResult] = useState<UnifiedCommandResult | null>(null);
  const [autoLoggedInfo, setAutoLoggedInfo] = useState<{
    mealId: MealSectionId;
    itemIds: string[];
    rawItems: ParsedCommandFoodItem[];
    totalKcal: number;
    totalP: number;
  } | null>(null);
  const [currentHourMeal] = useState<MealSectionId>(() =>
    inferMealSectionByHour(new Date().getHours())
  );
  const [reviewMeal, setReviewMeal] = useState<MealSectionId>(currentHourMeal);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [memorySaved, setMemorySaved] = useState(false);
  const [adjustmentApplied, setAdjustmentApplied] = useState(false);
  const [loggedSuggestionIdx, setLoggedSuggestionIdx] = useState<number | null>(null);

  const recorderRef = useRef<AudioRecordingHandle | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const micSupported = isAudioRecordingSupported();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (recorderRef.current) recorderRef.current.cancel();
    };
  }, []);

  const toReviewItems = (items: ParsedCommandFoodItem[]): ReviewItem[] =>
    items.map((it, idx) => ({
      ...it,
      _key: `rev-${Date.now()}-${idx}`,
      baseGrams: Math.max(1, Math.round(it.grams || 100)),
      baseKcal: Math.max(0, Math.round(it.kcal || 0)),
      baseP: Math.max(0, Math.round((it.p || 0) * 10) / 10),
      baseC: Math.max(0, Math.round((it.c || 0) * 10) / 10),
      baseF: Math.max(0, Math.round((it.f || 0) * 10) / 10),
    }));

  const clearPanel = () => {
    setResult(null);
    setAutoLoggedInfo(null);
    setReviewItems([]);
    setErrorMsg(null);
    setMemorySaved(false);
    setAdjustmentApplied(false);
    setLoggedSuggestionIdx(null);
  };

  const executeCommand = async (payload: {
    text?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    setIsProcessing(true);
    setErrorMsg(null);
    setAutoLoggedInfo(null);
    setReviewItems([]);
    setMemorySaved(false);
    setAdjustmentApplied(false);
    setLoggedSuggestionIdx(null);

    try {
      const tbcaFoods = await loadTbcaFoods().catch(() => []);
      const res = await runUnifiedCommand({
        ...payload,
        ctx: physiology,
        memory,
        customFoods,
        tbcaFoods,
        user,
        apiKey,
      });

      trackEvent('ai_command_sent', {
        intent: res.intent,
        input_mode: payload.audioBase64 ? 'voice' : 'text',
        confidence: res.confidence,
        source: res.source,
      });

      setResult(res);
      setReviewMeal(res.mealSection);

      if (res.intent === 'log_meal' && res.items.length > 0) {
        if (res.confidence === 'high') {
          // Smart Confirmation: Auto-log immediately with Undo / Edit
          const logged = res.items.map(parsedItemToLoggedFood);
          const totalKcal = logged.reduce((sum, it) => sum + it.baseKcal, 0);
          const totalP = Math.round(logged.reduce((sum, it) => sum + it.baseP, 0) * 10) / 10;
          const allVerified = res.items.every(
            (i) => i.groundedSource === 'Habitual' || i.groundedSource === 'Personalizado' || i.groundedSource === 'TBCA'
          );
          onCommitLoggedItems(
            res.mealSection,
            logged,
            allVerified ? 'precise' : 'estimated'
          );
          setAutoLoggedInfo({
            mealId: res.mealSection,
            itemIds: logged.map((l) => l.id),
            rawItems: res.items,
            totalKcal,
            totalP,
          });
        } else {
          // Medium / Low confidence: 1-tap Review Card
          setReviewItems(toReviewItems(res.items));
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível processar o comando agora.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmitText = (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const trimmed = (overrideText ?? inputText).trim();
    if (!trimmed || isProcessing || isRecording) return;
    setInputText('');
    void executeCommand({ text: trimmed });
  };

  const handleToggleMic = async () => {
    if (isProcessing) return;

    if (isRecording && recorderRef.current) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsRecording(false);
      setRecordSeconds(0);
      try {
        const audio = await recorderRef.current.stop();
        recorderRef.current = null;
        if (audio.durationMs < 400) {
          setErrorMsg('Áudio muito curto. Toque no microfone, fale e toque novamente para enviar.');
          return;
        }
        await executeCommand({
          audioBase64: audio.base64,
          audioMimeType: audio.mimeType,
        });
      } catch (err) {
        recorderRef.current = null;
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao encerrar gravação.');
      }
      return;
    }

    setErrorMsg(null);
    try {
      const handle = await startAudioRecording();
      recorderRef.current = handle;
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 44) {
            // Auto-stop at 45s safety cap
            void handleToggleMic();
            return 45;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Permissão de microfone negada ou indisponível.'
      );
    }
  };

  const handleCancelMic = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current) {
      recorderRef.current.cancel();
      recorderRef.current = null;
    }
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const handleUndoAutoLog = () => {
    if (!autoLoggedInfo) return;
    onUndoLoggedItems(autoLoggedInfo.mealId, autoLoggedInfo.itemIds);
    clearPanel();
  };

  const handleEditAutoLog = () => {
    if (!autoLoggedInfo) return;
    onUndoLoggedItems(autoLoggedInfo.mealId, autoLoggedInfo.itemIds);
    setReviewMeal(autoLoggedInfo.mealId);
    setReviewItems(toReviewItems(autoLoggedInfo.rawItems));
    setAutoLoggedInfo(null);
  };

  const handleUpdateReviewGrams = (key: string, nextGrams: number) => {
    const safeGrams = Math.max(0, Math.round(nextGrams));
    setReviewItems((prev) =>
      prev.map((it) => {
        if (it._key !== key) return it;
        const ratio = safeGrams / Math.max(1, it.baseGrams);
        return {
          ...it,
          grams: safeGrams,
          kcal: Math.round(it.baseKcal * ratio),
          p: Math.round(it.baseP * ratio * 10) / 10,
          c: Math.round(it.baseC * ratio * 10) / 10,
          f: Math.round(it.baseF * ratio * 10) / 10,
        };
      })
    );
  };

  const handleConfirmReview = () => {
    const valid = reviewItems.filter((it) => it.grams > 0);
    if (!valid.length) return;
    const logged = valid.map(parsedItemToLoggedFood);
    onCommitLoggedItems(reviewMeal, logged, 'estimated');
    clearPanel();
  };

  const handleLogSuggestion = (sug: CoachMealSuggestion, idx: number) => {
    const logged: LoggedFoodItem = {
      id: `sug-${Date.now()}-${idx}`,
      name: sug.title,
      baseQty: 1,
      unit: 'porção',
      step: 0.5,
      householdMeasure: sug.description.slice(0, 60),
      baseKcal: Math.round(sug.kcal),
      baseP: Math.round(sug.proteinG * 10) / 10,
      baseC: Math.round(sug.carbsG * 10) / 10,
      baseF: Math.round(sug.fatG * 10) / 10,
      currentQty: 1,
      blockTag: 'Copiloto',
    };
    onCommitLoggedItems(reviewMeal, [logged], 'estimated');
    setLoggedSuggestionIdx(idx);
  };

  const topUsualForNow = memory.usualMeals.find((u) => u.mealSection === currentHourMeal);

  const reviewTotals = reviewItems.reduce(
    (acc, it) => ({
      kcal: acc.kcal + it.kcal,
      p: Math.round((acc.p + it.p) * 10) / 10,
      c: Math.round((acc.c + it.c) * 10) / 10,
      f: Math.round((acc.f + it.f) * 10) / 10,
    }),
    { kcal: 0, p: 0, c: 0, f: 0 }
  );

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xs space-y-2.5">
      {/* Unified Input Bar */}
      <form onSubmit={handleSubmitText} className="flex items-center gap-1.5 sm:gap-2">
        {isRecording ? (
          <div className="flex-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
              <span className="text-xs font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                Gravando 0:{String(recordSeconds).padStart(2, '0')}
              </span>
              <span className="hidden sm:inline text-[11px] text-rose-600/80 dark:text-rose-400/80 truncate">
                Fale sua refeição ou pergunta...
              </span>
            </div>
            <button
              type="button"
              onClick={handleCancelMic}
              className="text-[11px] font-bold text-slate-500 hover:text-rose-600 px-1.5 py-0.5 cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex-1 relative">
            <input
              type="text"
              value={inputText}
              disabled={isProcessing}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Fale ou digite: '2 ovos e pão' ou 'o que comer agora?'"
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        )}

        {/* Voice Mic Button */}
        {micSupported && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void handleToggleMic()}
            aria-label={isRecording ? 'Parar e enviar áudio' : 'Gravar comando de voz'}
            title={isRecording ? 'Parar e enviar áudio' : 'Falar com o Copiloto'}
            className={`p-2.5 rounded-xl font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        {/* Plate Photo Shortcut */}
        {!isRecording && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => onOpenScanner(currentHourMeal)}
            aria-label="Registrar por foto"
            title="Foto do prato com IA"
            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-500/15 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
          </button>
        )}

        {/* Send Text Button */}
        {!isRecording && (
          <button
            type="submit"
            disabled={isProcessing || !inputText.trim()}
            aria-label="Enviar comando"
            className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
          >
            {isProcessing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        )}
      </form>

      {/* Quick Prompt Chips (shown when idle) */}
      {!result && !isProcessing && !errorMsg && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
          <button
            type="button"
            onClick={() => handleSubmitText(undefined, 'O que comer agora para bater minha meta?')}
            className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/15 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 whitespace-nowrap cursor-pointer transition-colors"
          >
            O que comer agora?
          </button>
          <button
            type="button"
            onClick={() => handleSubmitText(undefined, 'Vou jantar fora hoje, ajuste meu dia')}
            className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 hover:bg-emerald-500/15 text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 whitespace-nowrap cursor-pointer transition-colors"
          >
            Vou jantar fora hoje
          </button>
          {topUsualForNow && (
            <button
              type="button"
              onClick={() =>
                handleSubmitText(
                  undefined,
                  `Registrar meu habitual: ${topUsualForNow.label}`
                )
              }
              className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap cursor-pointer transition-colors"
            >
              Habitual: {topUsualForNow.label.slice(0, 28)}
            </button>
          )}
        </div>
      )}

      {/* Processing indicator */}
      {isProcessing && (
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
          <span>Analisando com Gemini IA + tabela TBCA e Memória Pessoal...</span>
        </div>
      )}

      {/* Error Banner */}
      {errorMsg && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3 py-2 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-1 hover:bg-rose-200/50 dark:hover:bg-rose-900/50 rounded-lg cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. HIGH-CONFIDENCE AUTO-LOG BANNER (with Undo + Edit) */}
      {autoLoggedInfo && result && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-emerald-900 dark:text-emerald-100">
                  Registrado em {MEAL_LABELS[autoLoggedInfo.mealId]} • {autoLoggedInfo.totalKcal} kcal •{' '}
                  {autoLoggedInfo.totalP}g P
                </p>
                {result.transcript && (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                    “{result.transcript}”
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={clearPanel}
              aria-label="Fechar aviso"
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {autoLoggedInfo.rawItems.map((it, idx) => (
              <span
                key={idx}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/80 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/50 text-slate-700 dark:text-slate-200"
              >
                {it.name} ({it.grams}g • {it.kcal} kcal)
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleUndoAutoLog}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              onClick={handleEditAutoLog}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>Ajustar porções</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. MEDIUM/LOW CONFIDENCE 1-TAP REVIEW CARD */}
      {reviewItems.length > 0 && result && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                <span>Confirme as porções estimadas</span>
              </p>
              {result.transcript && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  “{result.transcript}”
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={clearPanel}
              aria-label="Cancelar revisão"
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Meal Slot Selector */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {MEAL_OPTIONS.map((mId) => (
              <button
                key={mId}
                type="button"
                onClick={() => setReviewMeal(mId)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  reviewMeal === mId
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {MEAL_LABELS[mId]}
              </button>
            ))}
          </div>

          {/* Editable Items */}
          <div className="space-y-1.5">
            {reviewItems.map((item) => (
              <div
                key={item._key}
                className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate">{item.name}</span>
                    {item.groundedSource && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
                        {item.groundedSource}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {item.kcal} kcal • {item.p}P / {item.c}C / {item.f}G
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={2000}
                    value={item.grams}
                    onChange={(e) =>
                      handleUpdateReviewGrams(item._key, parseInt(e.target.value, 10) || 0)
                    }
                    aria-label={`Gramas de ${item.name}`}
                    className="w-16 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-bold text-right tabular-nums"
                  />
                  <span className="text-[11px] text-slate-400">g</span>
                  <button
                    type="button"
                    onClick={() =>
                      setReviewItems((prev) => prev.filter((x) => x._key !== item._key))
                    }
                    aria-label={`Remover ${item.name}`}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
              Total: {reviewTotals.kcal} kcal • {reviewTotals.p}g P
            </span>
            <button
              type="button"
              onClick={handleConfirmReview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Confirmar em {MEAL_LABELS[reviewMeal]}</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. COACH ANSWER & SUGGESTIONS */}
      {result && result.intent === 'ask_coach' && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed">
              {result.reply}
            </p>
            <button
              type="button"
              onClick={clearPanel}
              aria-label="Fechar resposta"
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {result.suggestions.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {result.suggestions.map((sug, idx) => {
                const isLogged = loggedSuggestionIdx === idx;
                return (
                  <div
                    key={idx}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                        {sug.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {sug.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        {Math.round(sug.kcal)} kcal • {Math.round(sug.proteinG)}g P
                      </span>
                      <button
                        type="button"
                        disabled={isLogged}
                        onClick={() => handleLogSuggestion(sug, idx)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                          isLogged
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        {isLogged ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Salvo</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>Registrar</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. ADJUST DAY PROPOSAL */}
      {result && result.intent === 'adjust_day' && result.dayAdjustment && (
        <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Sliders className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  Ajuste proposto para hoje:{' '}
                  {result.dayAdjustment.deltaKcal > 0 ? '+' : ''}
                  {result.dayAdjustment.deltaKcal} kcal ({result.dayAdjustment.note})
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  {result.reply}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearPanel}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={adjustmentApplied}
              onClick={() => {
                if (!result.dayAdjustment) return;
                onApplyDayAdjustment({
                  deltaKcal: result.dayAdjustment.deltaKcal,
                  note: result.dayAdjustment.note,
                  createdAt: new Date().toISOString(),
                });
                setAdjustmentApplied(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                adjustmentApplied
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{adjustmentApplied ? 'Ajuste aplicado à meta de hoje' : 'Aplicar ajuste hoje'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Optional 1-tap Memory Candidate Save Pill */}
      {result?.memoryCandidate && !memorySaved && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2">
          <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
            Salvar na Memória Pessoal:{' '}
            <strong className="text-slate-800 dark:text-slate-100">
              “{result.memoryCandidate.text}”
            </strong>
          </span>
          <button
            type="button"
            onClick={() => {
              if (!result.memoryCandidate) return;
              onSaveMemoryCandidate(result.memoryCandidate.kind, result.memoryCandidate.text);
              setMemorySaved(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/25 shrink-0 cursor-pointer"
          >
            <BookmarkPlus className="w-3 h-3" />
            <span>Salvar</span>
          </button>
        </div>
      )}
    </section>
  );
};
