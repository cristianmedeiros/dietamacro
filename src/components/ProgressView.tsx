import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Clock, Footprints, Play, Scale, Square, Trophy } from 'lucide-react';
import type { DayLog, FastingState } from '../types/dietamacro';
import { calcItemMacros, formatBrDate, getTodayIso, shiftIsoDate } from '../lib/storage';

interface ProgressViewProps {
  days: Record<string, DayLog>;
  selectedDate: string;
  currentDayLog: DayLog;
  targets: { kcal: number; p: number; steps: number };
  currentWeightKg: number;
  goalWeightKg: number;
  fasting: FastingState;
  onUpdateDayMetrics: (updates: { weightKg?: number; steps?: number }) => void;
  onUpdateFasting: (fasting: FastingState) => void;
}

const FASTING_WINDOWS: { label: FastingState['windowLabel']; hours: number }[] = [
  { label: '14:10', hours: 14 },
  { label: '16:8', hours: 16 },
  { label: '18:6', hours: 18 },
  { label: '20:4', hours: 20 },
];

export const ProgressView: React.FC<ProgressViewProps> = ({
  days,
  selectedDate,
  currentDayLog,
  targets,
  currentWeightKg,
  goalWeightKg,
  fasting,
  onUpdateDayMetrics,
  onUpdateFasting,
}) => {
  const [weightInput, setWeightInput] = useState(
    String(currentDayLog.weightKg ?? currentWeightKg)
  );
  const [stepsInput, setStepsInput] = useState(String(currentDayLog.steps || 0));
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!fasting.isActive) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [fasting.isActive]);

  // Last 7 days summary
  const last7Days = useMemo(() => {
    const today = getTodayIso();
    return Array.from({ length: 7 }, (_, i) => {
      const iso = shiftIsoDate(today, i - 6);
      const log = days[iso];
      let kcal = 0;
      let p = 0;
      if (log) {
        Object.values(log.meals).forEach((items) => {
          items.forEach((item) => {
            const m = calcItemMacros(item);
            kcal += m.kcal;
            p += m.p;
          });
        });
      }
      return {
        iso,
        shortLabel: formatBrDate(iso).slice(0, 5),
        kcal: Math.round(kcal),
        p: Math.round(p),
        steps: log?.steps || 0,
        weightKg: log?.weightKg,
      };
    });
  }, [days]);

  const maxKcal = Math.max(targets.kcal, ...last7Days.map((d) => d.kcal), 1);

  // Fasting elapsed
  const elapsedMs =
    fasting.isActive && fasting.startedAt
      ? Math.max(0, nowMs - new Date(fasting.startedAt).getTime())
      : 0;
  const elapsedHours = elapsedMs / 3_600_000;
  const fastPct = Math.min(100, (elapsedHours / Math.max(1, fasting.targetHours)) * 100);

  const formatDuration = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const toggleFast = () => {
    if (!fasting.isActive) {
      onUpdateFasting({
        ...fasting,
        isActive: true,
        startedAt: new Date().toISOString(),
      });
    } else {
      const endedAt = new Date().toISOString();
      const durationHours = Math.round(elapsedHours * 10) / 10;
      const reachedGoal = durationHours >= fasting.targetHours;
      onUpdateFasting({
        ...fasting,
        isActive: false,
        startedAt: null,
        streakCount: reachedGoal ? fasting.streakCount + 1 : fasting.streakCount,
        completedSessions: [
          {
            startedAt: fasting.startedAt || endedAt,
            endedAt,
            durationHours,
          },
          ...fasting.completedSessions.slice(0, 19),
        ],
      });
    }
  };

  const latestLoggedWeight =
    [...last7Days].reverse().find((d) => typeof d.weightKg === 'number')?.weightKg ??
    currentWeightKg;

  return (
    <div className="space-y-6">
      {/* 7-Day Adherence Chart */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-500" />
              <span>Histórico de Calorias (Últimos 7 Dias)</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Linha de referência: Meta atual de {targets.kcal} kcal
            </p>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
          {last7Days.map((d) => {
            const hPct = Math.round((d.kcal / maxKcal) * 100);
            const over = d.kcal > targets.kcal;
            return (
              <div key={d.iso} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-[10px] font-bold tabular-nums text-slate-500">
                  {d.kcal > 0 ? d.kcal : '—'}
                </span>
                <div className="w-full max-w-10 bg-slate-100 dark:bg-slate-800 rounded-t-lg h-28 flex items-end overflow-hidden">
                  <div
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      over ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                    style={{ height: `${Math.max(d.kcal > 0 ? 6 : 0, hPct)}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                  {d.shortLabel}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Weight & Steps + Intermittent Fasting */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Weight & Steps Card */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Scale className="w-4 h-4 text-emerald-500" />
            <span>Peso Corporal & Passos ({formatBrDate(selectedDate)})</span>
          </h3>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs tabular-nums">
            <div>
              <div className="text-slate-400">Peso Atual</div>
              <div className="text-xl font-extrabold">{latestLoggedWeight} kg</div>
            </div>
            <div className="text-right">
              <div className="text-slate-400">Peso Meta</div>
              <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {goalWeightKg} kg
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateDayMetrics({
                weightKg: parseFloat(weightInput) || undefined,
                steps: parseInt(stepsInput, 10) || 0,
              });
            }}
            className="grid grid-cols-2 gap-3"
          >
            <div>
              <label htmlFor="pr-weight" className="block text-xs font-semibold mb-1">
                Peso hoje (kg)
              </label>
              <input
                id="pr-weight"
                type="number"
                inputMode="decimal"
                step="0.1"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pr-steps" className="block text-xs font-semibold mb-1 flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5 text-emerald-500" />
                Passos (meta {targets.steps})
              </label>
              <input
                id="pr-steps"
                type="number"
                inputMode="numeric"
                step="100"
                value={stepsInput}
                onChange={(e) => setStepsInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="col-span-2 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              Salvar Peso e Passos do Dia
            </button>
          </form>
        </section>

        {/* Intermittent Fasting Timer (MacroFlow Core Feature) */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-500" />
              <span>Timer de Jejum Intermitente</span>
            </h3>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400">
              <Trophy className="w-3.5 h-3.5" />
              <span>{fasting.streakCount} jejuns completos</span>
            </span>
          </div>

          <div className="flex gap-1.5 flex-wrap">
            {FASTING_WINDOWS.map((w) => (
              <button
                key={w.label}
                type="button"
                disabled={fasting.isActive}
                onClick={() =>
                  onUpdateFasting({
                    ...fasting,
                    windowLabel: w.label,
                    targetHours: w.hours,
                  })
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border disabled:opacity-50 cursor-pointer ${
                  fasting.windowLabel === w.label
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-slate-900 text-white space-y-3">
            <div className="flex items-baseline justify-between tabular-nums">
              <span className="text-3xl font-extrabold tracking-tight">
                {fasting.isActive ? formatDuration(elapsedMs) : '00:00:00'}
              </span>
              <span className="text-xs text-slate-400">
                Meta: {fasting.targetHours}h ({Math.round(fastPct)}%)
              </span>
            </div>
            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${fastPct}%` }}
              />
            </div>
            <button
              type="button"
              onClick={toggleFast}
              className={`w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
                fasting.isActive
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {fasting.isActive ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  <span>Encerrar Jejum</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Iniciar Jejum ({fasting.windowLabel})</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
