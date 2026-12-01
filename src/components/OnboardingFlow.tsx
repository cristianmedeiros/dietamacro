import React, { useState } from 'react';
import { ArrowRight, Calculator, ClipboardList, Flame, LogIn, Utensils } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AnamneseData, GeneratedPlan } from '../types/dietamacro';
import { AnamneseView } from './AnamneseView';
import { trackEvent } from '../lib/analytics';

interface OnboardingFlowProps {
  user: User | null;
  anamnese: AnamneseData;
  geminiApiKey: string;
  onOpenAuth: () => void;
  onCompleteOnboarding: (anamnese: AnamneseData, plan: GeneratedPlan) => void;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  user,
  anamnese,
  geminiApiKey,
  onOpenAuth,
  onCompleteOnboarding,
}) => {
  const [started, setStarted] = useState(false);

  if (!started) {
    return (
      <div className="max-w-2xl mx-auto py-6 sm:py-10 space-y-6">
        <section className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 dark:bg-emerald-500/15 border border-slate-800 dark:border-emerald-500/30 flex items-center justify-center">
              <Flame className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Bem-vindo ao DietaMacro
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {user?.displayName
                  ? `Olá, ${user.displayName.split(' ')[0]}! Vamos montar seu plano.`
                  : 'Vamos montar seu plano brasileiro em 2 minutos.'}
              </h2>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Antes de começar a registrar suas refeições, faremos uma <strong>anamnese rápida em 4 seções</strong> para calcular suas metas reais de calorias, proteínas, carboidratos, gorduras, hidratação e blocos de comida brasileira do dia a dia.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <ClipboardList className="w-5 h-5 text-emerald-500" />
              <div className="text-xs font-bold">1. Anamnese em 4 Seções</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Dados físicos, saúde, treinos, rotina e preferências reais.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <Calculator className="w-5 h-5 text-emerald-500" />
              <div className="text-xs font-bold">2. Cálculo Transparente</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mifflin-St Jeor + blocos flexíveis de arroz, feijão, carnes e frutas.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <Utensils className="w-5 h-5 text-emerald-500" />
              <div className="text-xs font-bold">3. Diário & Foto IA</div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Registre por blocos, tabela TACO, código de barras ou foto do prato.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                trackEvent('onboarding_started');
                setStarted(true);
              }}
              className="flex-1 py-3 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-colors"
            >
              <span>Começar minha Anamnese</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="py-3 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4 text-emerald-500" />
                <span>Já tenho conta — Entrar</span>
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <AnamneseView
        user={user}
        anamnese={anamnese}
        currentPlan={null}
        geminiApiKey={geminiApiKey}
        isOnboarding={true}
        isPremium={true}
        onSaveAndApplyPlan={onCompleteOnboarding}
      />
    </div>
  );
};
