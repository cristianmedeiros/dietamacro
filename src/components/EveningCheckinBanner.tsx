import React from 'react';
import { Check, Clock, Moon, Sparkles, X } from 'lucide-react';
import type { LoggingConfidence, MealSectionId } from '../types/dietamacro';
import type { EveningGapStatus } from '../lib/weeklyCheckinEngine';

interface EveningCheckinBannerProps {
  gap: EveningGapStatus;
  onQuickLogMissing: (mealId: MealSectionId) => void;
  onCloseDayConfidence: (confidence: LoggingConfidence) => void;
  onDismiss: () => void;
}

const MEAL_NAMES: Record<MealSectionId, string> = {
  breakfast: 'Café da Manhã',
  lunch: 'Almoço',
  snack: 'Lanche',
  dinner: 'Jantar',
};

export const EveningCheckinBanner: React.FC<EveningCheckinBannerProps> = ({
  gap,
  onQuickLogMissing,
  onCloseDayConfidence,
  onDismiss,
}) => {
  const missingLabels = gap.missingMainMeals.map((m) => MEAL_NAMES[m]);
  const primaryMissing = gap.missingMainMeals[0] || 'dinner';

  return (
    <section className="rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800/70 p-3.5 sm:p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Moon className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <span>Check-in de 10s da Noite</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                Calibração TDEE
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
              {missingLabels.length > 0
                ? `Sem registro em: ${missingLabels.join(', ')}. Restam ${gap.remainingKcal} kcal e ${gap.remainingProteinG}g de proteína.`
                : `Consumo baixo registrado hoje (restam ${gap.remainingKcal} kcal). Faltou lançar algo?`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dispensar check-in da noite"
          className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onQuickLogMissing(primaryMissing)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Registrar {MEAL_NAMES[primaryMissing]}</span>
        </button>

        <button
          type="button"
          onClick={() => onCloseDayConfidence('precise')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <Check className="w-3.5 h-3.5 text-emerald-500" />
          <span>Dia encerrado (não comi mais)</span>
        </button>

        <button
          type="button"
          onClick={() => onCloseDayConfidence('incomplete')}
          title="Exclui o dia de hoje do cálculo do TDEE real para não distorcer sua média"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-xs font-bold text-slate-500 dark:text-slate-400 cursor-pointer"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Marcar como incompleto</span>
        </button>
      </div>
    </section>
  );
};
