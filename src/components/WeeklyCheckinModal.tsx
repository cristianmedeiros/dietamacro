import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  Dumbbell,
  Loader2,
  Moon,
  Scale,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PersonalMemory } from '../types/dietamacro';
import {
  generateWeeklyReviewNarrative,
  type WeeklyReviewNarrative,
} from '../lib/coachApi';
import { formatSleepDuration, GOAL_MODE_META } from '../lib/physiologyEngine';
import type { WeeklyCheckinProposal } from '../lib/weeklyCheckinEngine';
import { ModalDialog } from './ModalDialog';

interface WeeklyCheckinModalProps {
  open: boolean;
  proposal: WeeklyCheckinProposal;
  memory: PersonalMemory;
  user: User | null;
  apiKey: string;
  alreadyReviewed: boolean;
  onClose: () => void;
  onApplyProposal: (proposal: WeeklyCheckinProposal, narrative: WeeklyReviewNarrative) => void;
  onKeepCurrent: (proposal: WeeklyCheckinProposal, narrative: WeeklyReviewNarrative) => void;
}

export const WeeklyCheckinModal: React.FC<WeeklyCheckinModalProps> = ({
  open,
  proposal,
  memory,
  user,
  apiKey,
  alreadyReviewed,
  onClose,
  onApplyProposal,
  onKeepCurrent,
}) => {
  const proposalKey = `${proposal.weekKey}|${proposal.goalMode}|${proposal.proposedTargets.kcal}|${proposal.stats.validLoggedDays}`;
  const [aiResult, setAiResult] = useState<{
    key: string;
    narrative: WeeklyReviewNarrative;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    generateWeeklyReviewNarrative(proposal, { memory, user, apiKey })
      .then((res) => {
        if (!cancelled) {
          setAiResult({ key: proposalKey, narrative: res });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAiResult({
            key: proposalKey,
            narrative: {
              summary: proposal.summary,
              whyItMoved: proposal.whyItMoved,
              nextWeekFocus: proposal.nextWeekFocus,
              coachMemoryNote: proposal.coachMemoryNote,
              source: 'deterministic',
            },
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, proposal, proposalKey, memory, user, apiKey]);

  const loadingAi = open && aiResult?.key !== proposalKey;
  const narrative: WeeklyReviewNarrative =
    aiResult?.key === proposalKey
      ? aiResult.narrative
      : {
          summary: proposal.summary,
          whyItMoved: proposal.whyItMoved,
          nextWeekFocus: proposal.nextWeekFocus,
          coachMemoryNote: proposal.coachMemoryNote,
          source: 'deterministic',
        };

  const { stats, currentTargets, proposedTargets, deltaKcal } = proposal;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy="weekly-checkin-title"
      maxWidthClass="max-w-2xl"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CalendarCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h2 id="weekly-checkin-title" className="text-base font-extrabold flex items-center gap-2">
              <span>Revisão Semanal Adaptativa</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                {GOAL_MODE_META[proposal.goalMode].label}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <span>Semana {proposal.weekKey}</span>
              {loadingAi && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  • <Loader2 className="w-3 h-3 animate-spin" /> Refinando análise IA...
                </span>
              )}
              {!loadingAi && narrative.source === 'ai' && (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  • <Sparkles className="w-3 h-3" /> Gemini IA
                </span>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar revisão semanal"
          className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-5 overflow-y-auto space-y-5">
        {/* 4 Summary Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Scale className="w-3 h-3 text-emerald-500" /> EWMA
            </span>
            <p className="text-base font-extrabold tabular-nums mt-1">
              {stats.weeklyWeightDeltaKg !== null
                ? `${stats.weeklyWeightDeltaKg > 0 ? '+' : ''}${stats.weeklyWeightDeltaKg.toFixed(1)} kg/sem`
                : '--'}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              {stats.trendWeightKg ? `Base ${stats.trendWeightKg.toFixed(1)} kg` : 'Sem tendência'}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Target className="w-3 h-3 text-blue-500" /> Aderência
            </span>
            <p className="text-base font-extrabold tabular-nums mt-1">
              {stats.validLoggedDays}/7 dias
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              {stats.avgKcal ? `Média ${stats.avgKcal} kcal` : 'Sem registros'}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Dumbbell className="w-3 h-3 text-amber-500" /> Treinos
            </span>
            <p className="text-base font-extrabold tabular-nums mt-1">
              {stats.workoutsCount}x
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              {stats.totalWorkoutMinutes > 0 ? `${stats.totalWorkoutMinutes} min totais` : 'Sem sessões'}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
            <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
              <Moon className="w-3 h-3 text-indigo-400" /> Sono & TDEE
            </span>
            <p className="text-base font-extrabold tabular-nums mt-1">
              {formatSleepDuration(stats.avgSleepMinutes)}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              TDEE {stats.effectiveTdee} kcal/d
            </p>
          </div>
        </div>

        {/* Calm Data-Driven Narrative */}
        <div className="space-y-3">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {narrative.summary}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {narrative.whyItMoved}
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 p-3.5 flex items-start gap-2.5">
            <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                Foco dos próximos 7 dias
              </span>
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 mt-0.5">
                {narrative.nextWeekFocus}
              </p>
            </div>
          </div>
        </div>

        {/* Baseline Target Comparison */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Proposta de Meta Base (4P + 4C + 9G)
            </h3>
            <span
              className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full tabular-nums ${
                deltaKcal === 0
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  : deltaKcal > 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {deltaKcal === 0 ? 'Sem alteração' : `${deltaKcal > 0 ? '+' : ''}${deltaKcal} kcal/dia`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-3">
              <span className="text-[10px] font-bold uppercase text-slate-400">Base Atual</span>
              <p className="text-lg font-extrabold tabular-nums mt-0.5">
                {currentTargets.kcal.toLocaleString('pt-BR')} kcal
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {currentTargets.p}g P • {currentTargets.c}g C • {currentTargets.f}g G
              </p>
            </div>

            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3">
              <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                Nova Base Proposta
              </span>
              <p className="text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                {proposedTargets.kcal.toLocaleString('pt-BR')} kcal
              </p>
              <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 tabular-nums mt-0.5">
                {proposedTargets.p}g P • {proposedTargets.c}g C • {proposedTargets.f}g G
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
          {alreadyReviewed && (
            <span className="text-xs text-slate-400 sm:mr-auto">
              Revisão desta semana já registrada (você pode reajustar se quiser).
            </span>
          )}
          <button
            type="button"
            onClick={() => onKeepCurrent(proposal, narrative)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
          >
            Manter base atual
          </button>
          <button
            type="button"
            onClick={() => onApplyProposal(proposal, narrative)}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>
              {deltaKcal === 0
                ? 'Confirmar revisão da semana'
                : `Aplicar ${proposedTargets.kcal.toLocaleString('pt-BR')} kcal`}
            </span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
