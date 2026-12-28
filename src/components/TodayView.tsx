import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coffee,
  Droplets,
  Flame,
  Footprints,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  Sunset,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  DailyBriefData,
  DayAdjustment,
  DayLog,
  FoodItem,
  GoalMode,
  GoalPreset,
  LoggedFoodItem,
  LoggingConfidence,
  MealSectionId,
  MealSectionTarget,
  PersonalMemory,
} from '../types/dietamacro';
import type { PhysiologyContext } from '../lib/physiologyEngine';
import type { EveningGapStatus } from '../lib/weeklyCheckinEngine';
import { AiCopilotHeader } from './AiCopilotHeader';
import { EveningCheckinBanner } from './EveningCheckinBanner';
import { UnifiedCommandBar } from './UnifiedCommandBar';
import {
  calcItemMacros,
  formatBrDate,
  formatWeekdayBr,
  getTodayIso,
  shiftIsoDate,
} from '../lib/storage';

interface TodayViewProps {
  selectedDate: string;
  onChangeDate: (date: string) => void;
  dayLog: DayLog;
  targets: {
    kcal: number;
    p: number;
    c: number;
    f: number;
    fiber: number;
    sodium: number;
    waterMl: number;
    steps: number;
  };
  goalPresets: GoalPreset[];
  mealSections: MealSectionTarget[];
  physiology: PhysiologyContext;
  brief: DailyBriefData;
  briefLoading: boolean;
  healthSyncing: boolean;
  autoFlexEnabled: boolean;
  personalMemory: PersonalMemory;
  customFoods: FoodItem[];
  user: User | null;
  geminiApiKey: string;
  weeklyCheckinDue: boolean;
  eveningGap: EveningGapStatus;
  showEveningBanner: boolean;
  onChangeGoalMode: (mode: GoalMode) => void;
  onToggleAutoFlex: () => void;
  onRefreshBrief: () => void;
  onSyncHealth: () => void;
  onOpenMemory: () => void;
  onOpenWeeklyCheckin: () => void;
  onDismissEveningBanner: () => void;
  onChangeLoggingConfidence: (conf: LoggingConfidence) => void;
  onCommitCommandItems: (
    mealId: MealSectionId,
    items: LoggedFoodItem[],
    confidenceHint: LoggingConfidence
  ) => void;
  onUndoCommandItems: (mealId: MealSectionId, itemIds: string[]) => void;
  onApplyDayAdjustment: (adj: DayAdjustment) => void;
  onClearDayAdjustment: () => void;
  onSaveMemoryCandidate: (kind: 'preference' | 'pattern', text: string) => void;
  onApplyPreset: (preset: GoalPreset) => void;
  onUpdateItemQty: (mealId: MealSectionId, itemId: string, qty: number) => void;
  onStepItemQty: (mealId: MealSectionId, itemId: string, delta: number) => void;
  onRemoveItem: (mealId: MealSectionId, itemId: string) => void;
  onClearDay: () => void;
  onAddWater: (ml: number) => void;
  onToggleChecklist: (key: keyof DayLog['checklist']) => void;
  onOpenAddFood: (mealId: MealSectionId) => void;
  onOpenScanner: (mealId: MealSectionId) => void;
}

const MEAL_META: {
  id: MealSectionId;
  label: string;
  hint: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'breakfast', label: 'Café da Manhã', hint: 'Energia matinal', icon: Coffee },
  { id: 'lunch', label: 'Almoço', hint: 'Refeição principal', icon: Sun },
  { id: 'snack', label: 'Lanche da Tarde', hint: 'Ponte / pré-treino', icon: Sunset },
  { id: 'dinner', label: 'Jantar', hint: 'Recuperação noturna', icon: Moon },
];

export const TodayView: React.FC<TodayViewProps> = ({
  selectedDate,
  onChangeDate,
  dayLog,
  targets,
  goalPresets,
  mealSections,
  physiology,
  brief,
  briefLoading,
  healthSyncing,
  autoFlexEnabled,
  personalMemory,
  customFoods,
  user,
  geminiApiKey,
  weeklyCheckinDue,
  eveningGap,
  showEveningBanner,
  onChangeGoalMode,
  onToggleAutoFlex,
  onRefreshBrief,
  onSyncHealth,
  onOpenMemory,
  onOpenWeeklyCheckin,
  onDismissEveningBanner,
  onChangeLoggingConfidence,
  onCommitCommandItems,
  onUndoCommandItems,
  onApplyDayAdjustment,
  onClearDayAdjustment,
  onSaveMemoryCandidate,
  onApplyPreset,
  onUpdateItemQty,
  onStepItemQty,
  onRemoveItem,
  onClearDay,
  onAddWater,
  onToggleChecklist,
  onOpenAddFood,
  onOpenScanner,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [showMobileDetails, setShowMobileDetails] = useState(false);

  const mealTotals = useMemo(() => {
    const out: Record<
      MealSectionId,
      { kcal: number; p: number; c: number; f: number; fiber: number; sodium: number }
    > = {
      breakfast: { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 },
      lunch: { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 },
      snack: { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 },
      dinner: { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 },
    };

    (Object.keys(out) as MealSectionId[]).forEach((mealId) => {
      const items = dayLog.meals[mealId] || [];
      out[mealId] = items.reduce(
        (acc, item) => {
          const m = calcItemMacros(item);
          return {
            kcal: acc.kcal + m.kcal,
            p: Math.round((acc.p + m.p) * 10) / 10,
            c: Math.round((acc.c + m.c) * 10) / 10,
            f: Math.round((acc.f + m.f) * 10) / 10,
            fiber: Math.round((acc.fiber + m.fiber) * 10) / 10,
            sodium: acc.sodium + m.sodium,
          };
        },
        { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 }
      );
    });
    return out;
  }, [dayLog.meals]);

  const dailyTotals = useMemo(() => {
    return Object.values(mealTotals).reduce(
      (acc, m) => ({
        kcal: acc.kcal + m.kcal,
        p: Math.round((acc.p + m.p) * 10) / 10,
        c: Math.round((acc.c + m.c) * 10) / 10,
        f: Math.round((acc.f + m.f) * 10) / 10,
        fiber: Math.round((acc.fiber + m.fiber) * 10) / 10,
        sodium: acc.sodium + m.sodium,
      }),
      { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 }
    );
  }, [mealTotals]);

  const macroSplit = useMemo(() => {
    const pCal = dailyTotals.p * 4;
    const cCal = dailyTotals.c * 4;
    const fCal = dailyTotals.f * 9;
    const total = pCal + cCal + fCal;
    if (total <= 0) return { p: 0, c: 0, f: 0, hasData: false };
    const p = Math.round((pCal / total) * 100);
    const c = Math.round((cCal / total) * 100);
    const f = Math.max(0, 100 - p - c);
    return { p, c, f, hasData: true };
  }, [dailyTotals]);

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    onClearDay();
    setConfirmClear(false);
  };

  const todayIso = getTodayIso();
  const waterPct = Math.min(100, Math.round((dayLog.waterMl / Math.max(1, targets.waterMl)) * 100));
  const kcalPct = Math.min(100, targets.kcal > 0 ? (dailyTotals.kcal / targets.kcal) * 100 : 0);

  const macroCards = [
    {
      key: 'p',
      label: 'Proteínas',
      short: 'Prot',
      current: dailyTotals.p,
      target: targets.p,
      bar: 'bg-blue-500',
      text: 'text-blue-600 dark:text-blue-400',
      badge: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
    },
    {
      key: 'c',
      label: 'Carboidratos',
      short: 'Carb',
      current: dailyTotals.c,
      target: targets.c,
      bar: 'bg-amber-500',
      text: 'text-amber-600 dark:text-amber-400',
      badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
    },
    {
      key: 'f',
      label: 'Gorduras',
      short: 'Gord',
      current: dailyTotals.f,
      target: targets.f,
      bar: 'bg-rose-500',
      text: 'text-rose-600 dark:text-rose-400',
      badge: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
    },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* Top Bar: Single Compact Row on Mobile, Full Pills on Desktop */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="inline-flex items-center gap-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-0.5 sm:p-1">
          <button
            type="button"
            aria-label="Dia anterior"
            onClick={() => onChangeDate(shiftIsoDate(selectedDate, -1))}
            className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(todayIso)}
            className="px-2 sm:px-3 py-1 text-xs font-bold tabular-nums hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <span className="capitalize text-emerald-600 dark:text-emerald-400 mr-1">
              {formatWeekdayBr(selectedDate)}
            </span>
            <span className="sm:hidden">{formatBrDate(selectedDate).slice(0, 5)}</span>
            <span className="hidden sm:inline">{formatBrDate(selectedDate)}</span>
          </button>
          <button
            type="button"
            aria-label="Próximo dia"
            onClick={() => onChangeDate(shiftIsoDate(selectedDate, 1))}
            className="p-1.5 sm:p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Mobile Preset Select + Icon Clear */}
        <div className="flex sm:hidden items-center gap-1.5 flex-1 justify-end min-w-0">
          {goalPresets.length > 0 && (
            <select
              aria-label="Selecionar meta do dia"
              value={dayLog.activePresetId}
              onChange={(e) => {
                const found = goalPresets.find((p) => p.id === e.target.value);
                if (found) onApplyPreset(found);
              }}
              className="max-w-[155px] truncate bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400"
            >
              {goalPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleClearClick}
            aria-label={confirmClear ? 'Confirmar limpeza do dia' : 'Limpar dia'}
            title={confirmClear ? 'Toque novamente para confirmar' : 'Limpar dia'}
            className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
              confirmClear
                ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                : 'bg-white dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-800 hover:text-rose-500'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Desktop Preset Pills + Clear */}
        <div className="hidden sm:flex items-center gap-2 flex-wrap">
          {goalPresets.map((preset) => {
            const active = dayLog.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-emerald-400'
                }`}
              >
                {preset.name}
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleClearClick}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              confirmClear
                ? 'bg-rose-600 text-white border-rose-600 animate-pulse'
                : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-800 hover:text-rose-500'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{confirmClear ? 'Confirmar Limpeza?' : 'Limpar Dia'}</span>
          </button>
        </div>
      </div>

      {/* AI Co-pilot Home Header: Morning Brief + Goal Mode + Physiology Strip */}
      <AiCopilotHeader
        physiology={physiology}
        brief={brief}
        briefLoading={briefLoading}
        healthSyncing={healthSyncing}
        autoFlexEnabled={autoFlexEnabled}
        memoryCount={
          personalMemory.usualMeals.length +
          personalMemory.preferences.length +
          personalMemory.patterns.length
        }
        weeklyCheckinDue={weeklyCheckinDue}
        dayAdjustment={dayLog.dayAdjustment}
        onChangeGoalMode={onChangeGoalMode}
        onToggleAutoFlex={onToggleAutoFlex}
        onRefreshBrief={onRefreshBrief}
        onSyncHealth={onSyncHealth}
        onOpenMemory={onOpenMemory}
        onOpenWeeklyCheckin={onOpenWeeklyCheckin}
        onChangeLoggingConfidence={onChangeLoggingConfidence}
        onClearDayAdjustment={onClearDayAdjustment}
      />

      {/* Unified Multimodal Command Bar: Voice / Text / Photo -> Log | Coach | Adjust */}
      <UnifiedCommandBar
        physiology={physiology}
        memory={personalMemory}
        customFoods={customFoods}
        user={user}
        apiKey={geminiApiKey}
        onOpenScanner={onOpenScanner}
        onCommitLoggedItems={onCommitCommandItems}
        onUndoLoggedItems={onUndoCommandItems}
        onApplyDayAdjustment={onApplyDayAdjustment}
        onSaveMemoryCandidate={onSaveMemoryCandidate}
      />

      {/* Evening 10-second Backfill Check-in Banner */}
      {showEveningBanner && (
        <EveningCheckinBanner
          gap={eveningGap}
          onQuickLogMissing={(mealId) => onOpenAddFood(mealId)}
          onCloseDayConfidence={(conf) => {
            onChangeLoggingConfidence(conf);
            onDismissEveningBanner();
          }}
          onDismiss={onDismissEveningBanner}
        />
      )}

      {/* MOBILE Compact Calories-First Card (< md) — pulls meals right above the fold */}
      <section className="md:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 shadow-xs">
        {/* Calories Row */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <Flame className="w-4 h-4 text-emerald-500 self-center" />
              <span className="text-xl font-extrabold tracking-tight">{dailyTotals.kcal}</span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                / {targets.kcal} kcal
              </span>
            </div>
            <span
              className={`text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full ${
                dailyTotals.kcal > targets.kcal
                  ? 'bg-rose-500/15 text-rose-500'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {dailyTotals.kcal <= targets.kcal
                ? `${targets.kcal - dailyTotals.kcal} restam`
                : `+${dailyTotals.kcal - targets.kcal} acima`}
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                dailyTotals.kcal > targets.kcal ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${kcalPct}%` }}
            />
          </div>
        </div>

        {/* Compact 3-column P / C / G mini bars */}
        <div className="grid grid-cols-3 gap-2.5 pt-0.5">
          {macroCards.map((m) => {
            const pct = m.target > 0 ? Math.min(100, (m.current / m.target) * 100) : 0;
            return (
              <div key={m.key} className="space-y-1">
                <div className="flex items-baseline justify-between text-[11px] tabular-nums">
                  <span className={`font-bold ${m.text}`}>{m.short}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-900 dark:text-slate-100">{m.current}</strong>/
                    {m.target}g
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${m.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* 1-line Quick Water + Expandable Details Toggle */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span className="font-bold tabular-nums text-sky-600 dark:text-sky-400">
              {(dayLog.waterMl / 1000).toFixed(2)}L
            </span>
            <button
              type="button"
              onClick={() => onAddWater(250)}
              className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold cursor-pointer"
            >
              +250
            </button>
            <button
              type="button"
              onClick={() => onAddWater(500)}
              className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-400 text-[11px] font-bold cursor-pointer"
            >
              +500
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowMobileDetails((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer"
          >
            <span>{showMobileDetails ? 'Menos' : 'Detalhes'}</span>
            {showMobileDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Collapsible Mobile Details (Fiber, Sodium, Habits) */}
        {showMobileDetails && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] tabular-nums bg-slate-50 dark:bg-slate-950/50 rounded-xl px-3 py-2">
              <span>
                Fibras:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {dailyTotals.fiber}g / {targets.fiber}g
                </strong>
              </span>
              <span>
                Sódio:{' '}
                <strong
                  className={
                    dailyTotals.sodium > targets.sodium ? 'text-rose-500' : ''
                  }
                >
                  {dailyTotals.sodium} / {targets.sodium}mg
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { key: 'creatina', label: 'Creatina' },
                  { key: 'treino', label: 'Treino' },
                  { key: 'aguaMeta', label: `Água ${(targets.waterMl / 1000).toFixed(1)}L` },
                ] as const
              ).map((item) => {
                const checked = dayLog.checklist[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onToggleChecklist(item.key)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                      checked
                        ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* DESKTOP Full Progress Dashboard (md+) */}
      <section className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-xs">
        <div className="grid grid-cols-4 gap-3.5">
          {/* Calories Hero Card */}
          <div className="p-4 rounded-xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-800 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-emerald-400" />
                Calorias
              </span>
              <span
                className={`text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full ${
                  dailyTotals.kcal > targets.kcal
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {dailyTotals.kcal <= targets.kcal
                  ? `${targets.kcal - dailyTotals.kcal} restam`
                  : `+${dailyTotals.kcal - targets.kcal} acima`}
              </span>
            </div>

            <div className="my-2.5 flex items-baseline gap-1.5 tabular-nums">
              <span className="text-3xl font-extrabold tracking-tight">{dailyTotals.kcal}</span>
              <span className="text-xs text-slate-400">/ {targets.kcal} kcal</span>
            </div>

            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  dailyTotals.kcal > targets.kcal ? 'bg-rose-500' : 'bg-emerald-400'
                }`}
                style={{ width: `${kcalPct}%` }}
              />
            </div>
          </div>

          {/* Macro Cards */}
          {macroCards.map((m) => {
            const diff = Math.round((m.target - m.current) * 10) / 10;
            const isOver = diff < 0;
            const pct = m.target > 0 ? Math.min(100, (m.current / m.target) * 100) : 0;

            return (
              <div
                key={m.key}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {m.label}
                  </span>
                  <span
                    className={`text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full ${m.badge}`}
                  >
                    {isOver ? `+${Math.abs(diff)}g` : `${diff}g`}
                  </span>
                </div>

                <div className="my-2.5 flex items-baseline justify-between tabular-nums">
                  <div>
                    <span className="text-2xl font-extrabold">{m.current}</span>
                    <span className="text-xs text-slate-500 ml-1">/ {m.target}g</span>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {Math.round((m.current / Math.max(1, m.target)) * 100)}%
                  </span>
                </div>

                <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${m.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Dynamic Caloric Split + Water + Clinical Guardrails */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-12 gap-4 items-center">
          <div className="col-span-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-slate-400 text-[11px]">
                Divisão Calórica
              </span>
              {macroSplit.hasData ? (
                <div className="flex items-center gap-2.5 font-semibold tabular-nums">
                  <span className="text-blue-600 dark:text-blue-400">{macroSplit.p}% P</span>
                  <span className="text-amber-600 dark:text-amber-400">{macroSplit.c}% C</span>
                  <span className="text-rose-600 dark:text-rose-400">{macroSplit.f}% G</span>
                </div>
              ) : (
                <span className="text-slate-400">Adicione alimentos</span>
              )}
            </div>
            <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              {macroSplit.hasData && (
                <>
                  <div className="bg-blue-500 h-full" style={{ width: `${macroSplit.p}%` }} />
                  <div className="bg-amber-500 h-full" style={{ width: `${macroSplit.c}%` }} />
                  <div className="bg-rose-500 h-full" style={{ width: `${macroSplit.f}%` }} />
                </>
              )}
            </div>
          </div>

          <div className="col-span-4 flex items-center justify-between gap-2 bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/60 rounded-xl px-3 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-sky-700 dark:text-sky-400 flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5" />
                <span>
                  Água: {(dayLog.waterMl / 1000).toFixed(2)}L / {(targets.waterMl / 1000).toFixed(1)}L
                </span>
              </div>
              <div className="w-28 h-1.5 bg-sky-200 dark:bg-sky-900 rounded-full overflow-hidden mt-1">
                <div className="h-full bg-sky-500 rounded-full" style={{ width: `${waterPct}%` }} />
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {[250, 500].map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => onAddWater(ml)}
                  className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold tabular-nums cursor-pointer"
                >
                  +{ml}ml
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-3 flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-[11px] tabular-nums">
            <div>
              <div className="text-slate-400 font-semibold">Fibras</div>
              <div className="font-bold text-emerald-600 dark:text-emerald-400">
                {dailyTotals.fiber}g / {targets.fiber}g
              </div>
            </div>
            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />
            <div>
              <div className="text-slate-400 font-semibold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-500" />
                Sódio
              </div>
              <div
                className={`font-bold ${
                  dailyTotals.sodium > targets.sodium
                    ? 'text-rose-500'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {dailyTotals.sodium} / {targets.sodium}mg
              </div>
            </div>
          </div>
        </div>

        {/* Daily Habit Checklist */}
        <div className="flex items-center gap-2 flex-wrap pt-1">
          {(
            [
              { key: 'creatina', label: 'Creatina (3–5g)' },
              { key: 'treino', label: 'Treino / Cardio' },
              { key: 'aguaMeta', label: `Meta Água (${(targets.waterMl / 1000).toFixed(1)}L)` },
            ] as const
          ).map((item) => {
            const checked = dayLog.checklist[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggleChecklist(item.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  checked
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'bg-transparent border-slate-200 dark:border-slate-800 text-slate-500 hover:border-slate-400'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${
                    checked ? 'bg-emerald-500 text-white' : 'border border-slate-400'
                  }`}
                >
                  {checked && <Check className="w-2.5 h-2.5" />}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
          {dayLog.steps > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
              <Footprints className="w-3.5 h-3.5 text-emerald-500" />
              {dayLog.steps.toLocaleString('pt-BR')} / {targets.steps.toLocaleString('pt-BR')} passos
            </span>
          )}
        </div>
      </section>

      {/* Meal Sections */}
      <section className="space-y-3 sm:space-y-4">
        {MEAL_META.map(({ id, label, hint, icon: Icon }) => {
          const items: LoggedFoodItem[] = dayLog.meals[id] || [];
          const sub = mealTotals[id];
          const sectionTarget = mealSections.find((s) => s.id === id);

          return (
            <div
              key={id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-2xs"
            >
              {/* Meal Header */}
              <div className="px-3.5 sm:px-5 py-3 bg-slate-50/80 dark:bg-slate-950/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold truncate">{label}</h3>
                      <span className="text-[11px] text-slate-400 hidden sm:inline">
                        • {sectionTarget ? `Meta ~${sectionTarget.targetCalories} kcal` : hint}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] sm:text-xs tabular-nums">
                      <span className="font-bold">{sub.kcal} kcal</span>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {sub.p}P
                      </span>
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        {sub.c}C
                      </span>
                      <span className="font-semibold text-rose-600 dark:text-rose-400">
                        {sub.f}G
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Escanear ${label} com Foto IA`}
                    onClick={() => onOpenScanner(id)}
                    className="inline-flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold cursor-pointer"
                  >
                    <Camera className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Foto IA</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAddFood(id)}
                    className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                    <span className="hidden sm:inline">Adicionar</span>
                  </button>
                </div>
              </div>

              {/* Meal Items */}
              {items.length === 0 ? (
                <div className="px-4 py-3 sm:py-4 flex items-center justify-between gap-2 text-slate-400 text-xs">
                  <span className="truncate">
                    {sectionTarget?.selectionRule || `Nenhum item em ${label.toLowerCase()}.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAddFood(id)}
                    className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0 cursor-pointer"
                  >
                    + Adicionar
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {items.map((item) => {
                    const m = calcItemMacros(item);
                    return (
                      <div
                        key={item.id}
                        className="px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="flex items-center justify-between sm:justify-start gap-2 flex-1 min-w-0">
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold truncate">
                              {item.name}
                            </div>
                            {item.householdMeasure && (
                              <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                                {item.householdMeasure}
                              </div>
                            )}
                          </div>

                          <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 shrink-0">
                            <button
                              type="button"
                              aria-label="Diminuir porção"
                              onClick={() => onStepItemQty(id, item.id, -1)}
                              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-slate-700 font-bold text-xs cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              aria-label={`Quantidade de ${item.name}`}
                              value={item.currentQty}
                              onChange={(e) =>
                                onUpdateItemQty(
                                  id,
                                  item.id,
                                  Math.max(0, parseFloat(e.target.value) || 0)
                                )
                              }
                              className="w-12 sm:w-14 text-center bg-transparent text-xs font-bold tabular-nums focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500 pr-1.5 select-none">
                              {item.unit}
                            </span>
                            <button
                              type="button"
                              aria-label="Aumentar porção"
                              onClick={() => onStepItemQty(id, item.id, 1)}
                              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white dark:hover:bg-slate-700 font-bold text-xs cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 tabular-nums">
                          <div className="flex items-center gap-2 text-[11px] sm:text-xs">
                            <span className="font-bold">{m.kcal} kcal</span>
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-semibold">
                              {m.p}P
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-semibold">
                              {m.c}C
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 font-semibold">
                              {m.f}G
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Remover ${item.name}`}
                            onClick={() => onRemoveItem(id, item.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};
