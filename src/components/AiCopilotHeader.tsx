import React from 'react';
import {
  Activity,
  ArrowRight,
  Brain,
  CalendarCheck2,
  Dumbbell,
  HeartPulse,
  Loader2,
  Moon,
  RefreshCw,
  Scale,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type {
  DailyBriefData,
  DayAdjustment,
  GoalMode,
  LoggingConfidence,
} from '../types/dietamacro';
import { isNativePlatform } from '../lib/healthSync';
import {
  formatSleepDuration,
  GOAL_MODE_META,
  type PhysiologyContext,
} from '../lib/physiologyEngine';

interface AiCopilotHeaderProps {
  physiology: PhysiologyContext;
  brief: DailyBriefData;
  briefLoading: boolean;
  healthSyncing: boolean;
  autoFlexEnabled: boolean;
  memoryCount: number;
  weeklyCheckinDue: boolean;
  dayAdjustment?: DayAdjustment;
  onChangeGoalMode: (mode: GoalMode) => void;
  onToggleAutoFlex: () => void;
  onRefreshBrief: () => void;
  onSyncHealth: () => void;
  onOpenMemory: () => void;
  onOpenWeeklyCheckin: () => void;
  onChangeLoggingConfidence: (conf: LoggingConfidence) => void;
  onClearDayAdjustment: () => void;
}

const GOAL_MODES: GoalMode[] = ['cut', 'bulk', 'recomp', 'habits'];

export const AiCopilotHeader: React.FC<AiCopilotHeaderProps> = ({
  physiology,
  brief,
  briefLoading,
  healthSyncing,
  autoFlexEnabled,
  memoryCount,
  weeklyCheckinDue,
  dayAdjustment,
  onChangeGoalMode,
  onToggleAutoFlex,
  onRefreshBrief,
  onSyncHealth,
  onOpenMemory,
  onOpenWeeklyCheckin,
  onChangeLoggingConfidence,
  onClearDayAdjustment,
}) => {
  const { recovery, weightTrend, bodyCompTrend, tdee, adaptiveTargets, goalMode, todayIntake } =
    physiology;

  const confidenceCycle: Record<LoggingConfidence, LoggingConfidence> = {
    precise: 'estimated',
    estimated: 'incomplete',
    incomplete: 'precise',
  };
  const confidenceLabels: Record<LoggingConfidence, string> = {
    precise: 'Registro: Preciso',
    estimated: 'Registro: Estimado',
    incomplete: 'Registro: Incompleto',
  };

  const recoveryBadgeClass =
    recovery.tier === 'high'
      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
      : recovery.tier === 'moderate'
      ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10'
      : recovery.tier === 'low'
      ? 'text-rose-600 dark:text-rose-400 bg-rose-500/10'
      : 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800';

  const recoveryLabel =
    recovery.tier === 'high'
      ? 'Alta'
      : recovery.tier === 'moderate'
      ? 'Moderada'
      : recovery.tier === 'low'
      ? 'Baixa'
      : 'Sem dados';

  return (
    <section className="space-y-3">
      {/* Main AI Co-pilot Briefing Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
        {/* Header Row: Title + Goal Mode Switcher + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Copiloto Diário
                </h2>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                  {brief.source === 'ai' ? 'Gemini IA' : 'Motor Local'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {isNativePlatform && (
              <button
                type="button"
                disabled={healthSyncing}
                onClick={onSyncHealth}
                title="Sincronizar Health Connect (smart band + balança)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {healthSyncing ? (
                  <Loader2 className="w-3 h-3 animate-spin text-emerald-500" />
                ) : (
                  <Activity className="w-3 h-3 text-rose-500" />
                )}
                <span>Health</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenWeeklyCheckin}
              title="Abrir Revisão Semanal Adaptativa"
              className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                weeklyCheckinDue
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-transparent bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <CalendarCheck2 className="w-3 h-3 text-emerald-500" />
              <span>Semanal</span>
              {weeklyCheckinDue && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenMemory}
              title="Abrir Memória Pessoal editável"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
            >
              <Brain className="w-3 h-3 text-emerald-500" />
              <span>Memória</span>
              {memoryCount > 0 && (
                <span className="text-[10px] px-1 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {memoryCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleAutoFlex}
              title={
                autoFlexEnabled
                  ? 'Ajuste automático diário ativo (toque para pausar)'
                  : 'Ajuste automático diário pausado (toque para ativar)'
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                autoFlexEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Auto-flex</span>
            </button>

            <button
              type="button"
              disabled={briefLoading}
              onClick={onRefreshBrief}
              aria-label="Atualizar briefing do copiloto"
              title="Atualizar briefing"
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${briefLoading ? 'animate-spin text-emerald-500' : ''}`} />
            </button>
          </div>
        </div>

        {/* Goal Mode Selector Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1">
          {GOAL_MODES.map((mode) => {
            const active = goalMode === mode;
            const meta = GOAL_MODE_META[mode];
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeGoalMode(mode)}
                title={meta.desc}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        {/* Brief Narrative */}
        <div className="space-y-2">
          <p className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-50 leading-snug">
            {brief.headline}
          </p>
          {brief.summary && (
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {brief.summary}
            </p>
          )}
        </div>

        {/* Next Best Action Callout */}
        <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 px-3.5 py-2.5 flex items-start gap-2.5">
          <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
              Próximo passo
            </span>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
              {brief.nextAction}
            </p>
          </div>
        </div>

        {/* Signal Chips + Transparent Auto-Flex Reasons + Confidence Pill */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {adaptiveTargets.deltaKcal !== 0 && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                adaptiveTargets.deltaKcal > 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              <Zap className="w-3 h-3" />
              <span>
                Meta adaptada: {adaptiveTargets.deltaKcal > 0 ? '+' : ''}
                {adaptiveTargets.deltaKcal} kcal (base {adaptiveTargets.baseKcal})
              </span>
            </span>
          )}
          {dayAdjustment && (
            <button
              type="button"
              onClick={onClearDayAdjustment}
              title="Remover ajuste manual do dia"
              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-rose-500/15 hover:text-rose-600 cursor-pointer"
            >
              <span>
                Ajuste: {dayAdjustment.note} ({dayAdjustment.deltaKcal > 0 ? '+' : ''}
                {dayAdjustment.deltaKcal} kcal)
              </span>
              <X className="w-3 h-3" />
            </button>
          )}
          {adaptiveTargets.reasons.map((reason, idx) => (
            <span
              key={`reason-${idx}`}
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              {reason}
            </span>
          ))}
          {brief.signals.map((sig, idx) => (
            <span
              key={`sig-${idx}`}
              className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300"
            >
              {sig}
            </span>
          ))}
          <button
            type="button"
            onClick={() => onChangeLoggingConfidence(confidenceCycle[todayIntake.confidence])}
            title="Define como este dia entra no cálculo do TDEE adaptativo (toque para alternar)"
            className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
          >
            {confidenceLabels[todayIntake.confidence]}
          </button>
        </div>
      </div>

      {/* Compact 4-Tile Physiology Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
        {/* Tile 1: Recovery & Sleep */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Moon className="w-3 h-3 text-indigo-400" />
              Recuperação
            </span>
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${recoveryBadgeClass}`}>
              {recoveryLabel}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold tabular-nums">
              {recovery.score !== null ? `${recovery.score}` : '--'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {recovery.sleepMinutes ? `• Sono ${formatSleepDuration(recovery.sleepMinutes)}` : 'Sincronize band'}
            </span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
            {recovery.restingHeartRateBpm || recovery.hrvMs
              ? [
                  recovery.restingHeartRateBpm ? `FCR ${recovery.restingHeartRateBpm} bpm` : null,
                  recovery.hrvMs ? `HRV ${recovery.hrvMs} ms` : null,
                ]
                  .filter(Boolean)
                  .join(' • ')
              : 'Sono, FCR e HRV via Health'}
          </p>
        </div>

        {/* Tile 2: EWMA Weight Trend */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Scale className="w-3 h-3 text-emerald-500" />
              Peso EWMA
            </span>
            {weightTrend.weeklyDeltaKg !== null && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md inline-flex items-center gap-0.5 tabular-nums ${
                  weightTrend.paceStatus === 'on_track'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                }`}
              >
                {weightTrend.weeklyDeltaKg <= 0 ? (
                  <TrendingDown className="w-2.5 h-2.5" />
                ) : (
                  <TrendingUp className="w-2.5 h-2.5" />
                )}
                {weightTrend.weeklyDeltaKg > 0 ? '+' : ''}
                {weightTrend.weeklyDeltaKg.toFixed(1)}/sem
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold tabular-nums">
              {weightTrend.trendWeightKg !== null ? `${weightTrend.trendWeightKg.toFixed(1)}` : '--'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">kg</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            {weightTrend.waterRetentionFlag
              ? 'Pico provável de retenção'
              : weightTrend.latestScaleWeightKg !== null
              ? `Balança: ${weightTrend.latestScaleWeightKg.toFixed(1)} kg (${weightTrend.sampleCount}d)`
              : 'Sem pesagens recentes'}
          </p>
        </div>

        {/* Tile 3: Smart Scale Body Composition */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <HeartPulse className="w-3 h-3 text-rose-500" />
              Composição
            </span>
            {bodyCompTrend.leanMassAlert && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400">
                Proteger MM
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold tabular-nums">
              {bodyCompTrend.trendBodyFatPercent !== null
                ? `${bodyCompTrend.trendBodyFatPercent.toFixed(1)}%`
                : '--'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">BF</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
            {bodyCompTrend.trendLeanMassKg !== null
              ? `Massa magra: ${bodyCompTrend.trendLeanMassKg.toFixed(1)} kg`
              : 'Balança BIA (suavizada 30d)'}
          </p>
        </div>

        {/* Tile 4: Workouts & Adaptive TDEE */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Dumbbell className="w-3 h-3 text-amber-500" />
              Gasto & Treino
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 inline-flex items-center gap-0.5">
              <Brain className="w-2.5 h-2.5" />
              {tdee.confidence === 'baseline_only' ? 'Base' : 'Real'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-extrabold tabular-nums">
              {tdee.effectiveTdee.toLocaleString('pt-BR')}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">kcal/d</span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
            {adaptiveTargets.workoutMinutes > 0
              ? `Hoje: ${adaptiveTargets.workoutMinutes} min (~${adaptiveTargets.workoutKcal} kcal)`
              : tdee.validIntakeDays > 0
              ? `${tdee.validIntakeDays}/14 dias válidos p/ TDEE`
              : 'Sem treino sincronizado hoje'}
          </p>
        </div>
      </div>
    </section>
  );
};
