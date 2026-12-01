import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardList,
  Crown,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AnamneseData, GeneratedPlan, WeekdayId } from '../types/dietamacro';
import {
  enhancePlanWithGemini,
  generateBrazilianPlanOffline,
  WEEKDAY_LABELS,
} from '../lib/nutritionEngine';
import { enhancePlanViaProxy, isBillingApiConfigured } from '../lib/billing';

interface AnamneseViewProps {
  user?: User | null;
  anamnese: AnamneseData;
  currentPlan: GeneratedPlan | null;
  geminiApiKey: string;
  isOnboarding?: boolean;
  isPremium?: boolean;
  onOpenPremium?: (featureContext?: string) => void;
  onSaveAndApplyPlan: (anamnese: AnamneseData, plan: GeneratedPlan) => void;
}

const CLINICAL_OPTIONS = [
  'Colesterol alto',
  'Hipertensão',
  'Resistência à insulina / Pré-diabetes',
  'Gastrite / Refluxo',
  'Hipotireoidismo',
  'Esteatose hepática',
];

const ALLERGY_OPTIONS = ['Lactose', 'Glúten', 'Frutos do mar', 'Amendoim / Castanhas', 'Ovo'];

const SUPPLEMENT_OPTIONS = [
  'Creatina (3–5g/dia)',
  'Whey Protein',
  'Ômega-3',
  'Vitamina D3',
];

const STEPS = [
  { id: 1, title: '1. Dados Físicos' },
  { id: 2, title: '2. Rotina & Álcool' },
  { id: 3, title: '3. Preferências' },
  { id: 4, title: '4. Lanches & Alergias' },
  { id: 5, title: '5. Seu Plano' },
];

export const AnamneseView: React.FC<AnamneseViewProps> = ({
  user = null,
  anamnese,
  currentPlan,
  geminiApiKey,
  isOnboarding = false,
  isPremium = false,
  onOpenPremium,
  onSaveAndApplyPlan,
}) => {
  const [step, setStep] = useState<number>(isOnboarding || !currentPlan ? 1 : 5);
  const [form, setForm] = useState<AnamneseData>(anamnese);
  const [plan, setPlan] = useState<GeneratedPlan | null>(currentPlan);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [enhancingAi, setEnhancingAi] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [appliedBanner, setAppliedBanner] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const validateStep1 = (): boolean => {
    if (form.age < 14 || form.age > 100) {
      setValidationError('Informe uma idade válida entre 14 e 100 anos.');
      return false;
    }
    if (form.heightCm < 100 || form.heightCm > 240) {
      setValidationError('Informe sua altura em centímetros (ex.: 174).');
      return false;
    }
    if (form.currentWeightKg < 30 || form.currentWeightKg > 300) {
      setValidationError('Informe seu peso atual em kg (ex.: 85).');
      return false;
    }
    if (form.goalWeightKg < 30 || form.goalWeightKg > 300) {
      setValidationError('Informe seu peso meta em kg (ex.: 78).');
      return false;
    }
    setValidationError(null);
    return true;
  };

  const goToStep = (next: number) => {
    if (next > 1 && step === 1 && !validateStep1()) return;
    if (next === 5 && !plan) return;
    setValidationError(null);
    setStep(next);
    setTimeout(() => headingRef.current?.focus(), 20);
  };

  const toggleArrayItem = (field: 'clinicalConditions' | 'allergies' | 'supplements', value: string) => {
    setForm((prev) => {
      const list = prev[field];
      const exists = list.includes(value);
      return {
        ...prev,
        [field]: exists ? list.filter((i) => i !== value) : [...list, value],
      };
    });
  };

  const handleGeneratePlan = async (useGemini: boolean) => {
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    setAiMessage(null);
    const offlinePlan = generateBrazilianPlanOffline(form);
    setPlan(offlinePlan);

    if (useGemini) {
      if (!isBillingApiConfigured && !geminiApiKey.trim()) {
        setAiMessage(
          'Plano base calculado offline! Depois você pode adicionar sua chave Gemini em Ajustes para personalizar ainda mais.'
        );
        setStep(5);
        return;
      }
      setEnhancingAi(true);
      try {
        let enhanced: GeneratedPlan;
        if (isBillingApiConfigured) {
          const idToken = user ? await user.getIdToken() : null;
          const prompt = `Você é um nutricionista esportivo brasileiro especialista em dieta flexível com comida brasileira real (TACO/TBCA).
Com base nesta anamnese, refine as 5 Regras de Ouro, o Resumo Clínico e 4 Trocas Inteligentes de Lanches para o perfil abaixo.
NÃO adicione suplementos que o usuário não usa. Respeite aversões (${form.hatedFoods || 'nenhuma'}) e alergias (${form.allergies.join(', ') || 'nenhuma'}).
Perfil: ${form.age} anos, ${form.sex === 'male' ? 'Masculino' : 'Feminino'}, ${form.heightCm} cm, ${form.currentWeightKg} kg → Meta: ${form.goalWeightKg} kg.
Metas: ${offlinePlan.dailyKcal} kcal | ${offlinePlan.proteinG}g P | ${offlinePlan.carbsG}g C | ${offlinePlan.fatG}g G.
Condições clínicas: ${form.clinicalConditions.join(', ') || 'Nenhuma'}.
Favoritos: ${form.favoriteFoods || 'Comida brasileira do dia a dia'}.`;
          const parsed = await enhancePlanViaProxy(idToken, prompt);
          enhanced = {
            ...offlinePlan,
            generatedAt: new Date().toISOString(),
            generatedBy: 'gemini-ai',
            clinicalSummary: parsed.clinicalSummary || offlinePlan.clinicalSummary,
            goldenRules:
              Array.isArray(parsed.goldenRules) && parsed.goldenRules.length
                ? parsed.goldenRules
                : offlinePlan.goldenRules,
            snackSwaps:
              Array.isArray(parsed.snackSwaps) && parsed.snackSwaps.length
                ? parsed.snackSwaps
                : offlinePlan.snackSwaps,
          };
        } else {
          enhanced = await enhancePlanWithGemini(form, offlinePlan, geminiApiKey);
        }
        setPlan(enhanced);
        setAiMessage('Plano personalizado com sucesso via Gemini 2.5 Flash!');
      } catch (err) {
        setAiMessage(
          `Plano offline calculado. Gemini indisponível agora (${err instanceof Error ? err.message : 'erro'}).`
        );
      } finally {
        setEnhancingAi(false);
      }
    }
    setStep(5);
  };

  const handleApply = () => {
    if (!plan) return;
    onSaveAndApplyPlan(form, plan);
    if (!isOnboarding) {
      setAppliedBanner(true);
      setTimeout(() => setAppliedBanner(false), 3500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wizard Step Indicator */}
      <nav
        aria-label="Etapas da Anamnese"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-emerald-500" />
            <span className="text-sm font-bold">
              {isOnboarding
                ? 'Passo Obrigatório: Sua Anamnese Nutricional'
                : 'Anamnese Nutricional DietaMacro'}
            </span>
          </div>
          {step === 5 && !isOnboarding && (
            <button
              type="button"
              onClick={() => goToStep(1)}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Refazer Anamnese
            </button>
          )}
        </div>
        <ol className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STEPS.map((s) => {
            const isActive = step === s.id;
            const isDone = step > s.id;
            const disabled = s.id === 5 && !plan;
            return (
              <li key={s.id} aria-current={isActive ? 'step' : undefined}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => goToStep(s.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-[11px] font-bold border transition-colors ${
                    disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isActive
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : isDone
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-slate-50 dark:bg-slate-950/50 text-slate-500 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {s.title}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step 1: Dados Físicos, Saúde e Objetivos */}
      {step === 1 && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div>
            <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold focus:outline-none">
              Seção 1: Dados Físicos, Saúde e Objetivos
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Usamos esses dados para calcular sua Taxa Metabólica Basal (Mifflin-St Jeor) e metas exatas.
            </p>
          </div>

          {validationError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="an-age" className="block text-xs font-semibold mb-1">
                Idade (anos) *
              </label>
              <input
                id="an-age"
                type="number"
                inputMode="numeric"
                min={14}
                max={100}
                placeholder="Ex.: 35"
                value={form.age || ''}
                onChange={(e) => setForm({ ...form, age: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="an-sex" className="block text-xs font-semibold mb-1">
                Sexo biológico (Mifflin-St Jeor)
              </label>
              <select
                id="an-sex"
                value={form.sex}
                onChange={(e) => setForm({ ...form, sex: e.target.value as 'male' | 'female' })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="male">Masculino</option>
                <option value="female">Feminino</option>
              </select>
            </div>

            <div>
              <label htmlFor="an-height" className="block text-xs font-semibold mb-1">
                Altura (cm) *
              </label>
              <input
                id="an-height"
                type="number"
                inputMode="numeric"
                min={100}
                max={240}
                placeholder="Ex.: 175"
                value={form.heightCm || ''}
                onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="an-weight" className="block text-xs font-semibold mb-1">
                Peso atual (kg) *
              </label>
              <input
                id="an-weight"
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={300}
                placeholder="Ex.: 85"
                value={form.currentWeightKg || ''}
                onChange={(e) => setForm({ ...form, currentWeightKg: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="an-goal-weight" className="block text-xs font-semibold mb-1">
                Peso meta (kg) *
              </label>
              <input
                id="an-goal-weight"
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={300}
                placeholder="Ex.: 78"
                value={form.goalWeightKg || ''}
                onChange={(e) => setForm({ ...form, goalWeightKg: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="an-pace" className="block text-xs font-semibold mb-1">
                Objetivo e Ritmo
              </label>
              <select
                id="an-pace"
                value={`${form.goalType}:${form.pace}`}
                onChange={(e) => {
                  const [goalType, pace] = e.target.value.split(':') as [
                    AnamneseData['goalType'],
                    AnamneseData['pace'],
                  ];
                  setForm({ ...form, goalType, pace });
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="cut:sustainable">Perder gordura — Constante e sustentável (-500 kcal)</option>
                <option value="cut:aggressive">Perder gordura — Mais rápido (-650 kcal)</option>
                <option value="maintain:sustainable">Manutenção / Recomposição</option>
                <option value="bulk:sustainable">Ganho de massa magra limpo (+300 kcal)</option>
              </select>
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold mb-1">
              Condições clínicas relevantes (opcional — calibra fibras, sódio e gorduras)
            </legend>
            <div className="flex flex-wrap gap-2">
              {CLINICAL_OPTIONS.map((cond) => {
                const active = form.clinicalConditions.includes(cond);
                return (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => toggleArrayItem('clinicalConditions', cond)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {cond}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => goToStep(2)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Próxima: Rotina e Treinos</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Step 2: Estilo de Vida e Rotina */}
      {step === 2 && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold focus:outline-none">
            Seção 2: Estilo de Vida, Treinos e Álcool
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="an-work" className="block text-xs font-semibold mb-1">
                Rotina de trabalho
              </label>
              <select
                id="an-work"
                value={form.workActivity}
                onChange={(e) =>
                  setForm({ ...form, workActivity: e.target.value as AnamneseData['workActivity'] })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="sedentary">Sentado / Escritório / Home Office</option>
                <option value="light">Em pé parte do dia / deslocamentos leves</option>
                <option value="moderate">Caminha bastante no trabalho</option>
                <option value="active">Trabalho físico intenso</option>
              </select>
            </div>

            <div>
              <label htmlFor="an-stress" className="block text-xs font-semibold mb-1">
                Nível de estresse diário
              </label>
              <select
                id="an-stress"
                value={form.stressLevel}
                onChange={(e) =>
                  setForm({ ...form, stressLevel: e.target.value as AnamneseData['stressLevel'] })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="low">Baixo</option>
                <option value="moderate">Moderado</option>
                <option value="high">Alto</option>
              </select>
            </div>

            <div>
              <label htmlFor="an-strength" className="block text-xs font-semibold mb-1">
                Musculação (treinos / semana)
              </label>
              <input
                id="an-strength"
                type="number"
                inputMode="numeric"
                min="0"
                max="7"
                placeholder="0"
                value={form.strengthSessionsPerWeek}
                onChange={(e) =>
                  setForm({ ...form, strengthSessionsPerWeek: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="an-cardio" className="block text-xs font-semibold mb-1">
                Cardio / Spinning / Corrida (sessões / semana)
              </label>
              <input
                id="an-cardio"
                type="number"
                inputMode="numeric"
                min="0"
                max="14"
                placeholder="0"
                value={form.cardioSessionsPerWeek}
                onChange={(e) =>
                  setForm({ ...form, cardioSessionsPerWeek: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-3">
            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={form.consumesAlcohol}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm({
                    ...form,
                    consumesAlcohol: checked,
                    alcoholSchedules:
                      checked && (!form.alcoholSchedules || form.alcoholSchedules.length === 0)
                        ? [{ id: crypto.randomUUID(), weekday: 'sexta', kcal: 0 }]
                        : form.alcoholSchedules || [],
                  });
                }}
                className="rounded accent-emerald-600"
              />
              <span>Consumo bebidas alcoólicas</span>
            </label>

            {form.consumesAlcohol && (
              <div className="space-y-2.5 pt-1">
                {(form.alcoholSchedules || []).map((entry, idx) => (
                  <div
                    key={entry.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`an-alc-day-${entry.id}`}
                        className="block text-xs font-semibold mb-1"
                      >
                        Dia da semana
                      </label>
                      <select
                        id={`an-alc-day-${entry.id}`}
                        value={entry.weekday}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            alcoholSchedules: prev.alcoholSchedules.map((item) =>
                              item.id === entry.id
                                ? { ...item, weekday: e.target.value as WeekdayId }
                                : item
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold text-sm"
                      >
                        {(Object.entries(WEEKDAY_LABELS) as [WeekdayId, string][]).map(
                          ([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div className="sm:col-span-5">
                      <label
                        htmlFor={`an-alc-kcal-${entry.id}`}
                        className="block text-xs font-semibold mb-1"
                      >
                        Orçamento (kcal)
                      </label>
                      <input
                        id={`an-alc-kcal-${entry.id}`}
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="25"
                        placeholder="Ex.: 450"
                        value={entry.kcal || ''}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            alcoholSchedules: prev.alcoholSchedules.map((item) =>
                              item.id === entry.id
                                ? { ...item, kcal: Math.max(0, Number(e.target.value) || 0) }
                                : item
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-bold tabular-nums"
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-center gap-1.5">
                      {idx === (form.alcoholSchedules || []).length - 1 && (
                        <button
                          type="button"
                          aria-label="Adicionar outro dia"
                          title="Adicionar outro dia"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              alcoholSchedules: [
                                ...(prev.alcoholSchedules || []),
                                { id: crypto.randomUUID(), weekday: 'sabado', kcal: 0 },
                              ],
                            }))
                          }
                          className="flex-1 sm:flex-none p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                      {(form.alcoholSchedules || []).length > 1 && (
                        <button
                          type="button"
                          aria-label="Remover dia"
                          title="Remover dia"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              alcoholSchedules: prev.alcoholSchedules.filter(
                                (item) => item.id !== entry.id
                              ),
                            }))
                          }
                          className="flex-1 sm:flex-none p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-rose-500 hover:border-rose-400 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <p className="text-[11px] text-slate-400">
                  Ref.: 1 lata cerveja = 150 kcal | 1 taça vinho = 125 kcal | 1 dose destilado = 115 kcal
                </p>
              </div>
            )}
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => goToStep(1)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar</span>
            </button>
            <button
              type="button"
              onClick={() => goToStep(3)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Próxima: Preferências</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Step 3: Preferências, Restrições e Logística */}
      {step === 3 && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold focus:outline-none">
            Seção 3: Preferências Alimentares, Cozinha e Suplementos
          </h2>

          <div className="space-y-4">
            <div>
              <label htmlFor="an-favs" className="block text-xs font-semibold mb-1">
                Pratos e alimentos que não podem faltar na sua semana
              </label>
              <textarea
                id="an-favs"
                rows={2}
                placeholder="Ex.: Carnes magras, arroz, feijão, ovos, queijo minas, salada, frutas..."
                value={form.favoriteFoods}
                onChange={(e) => setForm({ ...form, favoriteFoods: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label htmlFor="an-hated" className="block text-xs font-semibold mb-1">
                Alimentos que você não come de jeito nenhum (opcional)
              </label>
              <input
                id="an-hated"
                type="text"
                placeholder="Ex.: Miúdos, fígado, jiló..."
                value={form.hatedFoods}
                onChange={(e) => setForm({ ...form, hatedFoods: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="an-cook" className="block text-xs font-semibold mb-1">
                  Logística na cozinha
                </label>
                <select
                  id="an-cook"
                  value={form.cookingLogistics}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cookingLogistics: e.target.value as AnamneseData['cookingLogistics'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  <option value="everyday_simple">Comida do dia a dia prática (sem complicação)</option>
                  <option value="quick">Rápida na hora (até 15 min)</option>
                  <option value="meal_prep">Marmitas em lote (Meal Prep)</option>
                  <option value="elaborate">Gosta de receitas elaboradas</option>
                </select>
              </div>

              <div>
                <label htmlFor="an-budget" className="block text-xs font-semibold mb-1">
                  Orçamento
                </label>
                <select
                  id="an-budget"
                  value={form.budget}
                  onChange={(e) =>
                    setForm({ ...form, budget: e.target.value as AnamneseData['budget'] })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  <option value="economic">Econômico</option>
                  <option value="moderate">Moderado</option>
                  <option value="flexible">Flexível</option>
                </select>
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-bold mb-1">
                Suplementos que você REALMENTE usa hoje (o app não empurra extras!)
              </legend>
              <div className="flex flex-wrap gap-2">
                {SUPPLEMENT_OPTIONS.map((sup) => {
                  const active = form.supplements.includes(sup);
                  return (
                    <button
                      key={sup}
                      type="button"
                      onClick={() => toggleArrayItem('supplements', sup)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {sup}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="flex justify-between">
            <button
              type="button"
              onClick={() => goToStep(2)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar</span>
            </button>
            <button
              type="button"
              onClick={() => goToStep(4)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Próxima: Lanches & Alergias</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Step 4: Beliscos, Lanches e Alergias */}
      {step === 4 && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold focus:outline-none">
            Seção 4: Hábitos de Lanches e Alergias
          </h2>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold mb-1">
              Alergias ou intolerâncias (segurança obrigatória)
            </legend>
            <div className="flex flex-wrap gap-2">
              {ALLERGY_OPTIONS.map((al) => {
                const active = form.allergies.includes(al);
                return (
                  <button
                    key={al}
                    type="button"
                    onClick={() => toggleArrayItem('allergies', al)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      active
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {al}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="an-snacks" className="block text-xs font-semibold mb-1">
                Lanches atuais entre refeições (opcional)
              </label>
              <input
                id="an-snacks"
                type="text"
                placeholder="Ex.: Fruta, café com leite, pão de queijo..."
                value={form.currentSnacks}
                onChange={(e) => setForm({ ...form, currentSnacks: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
              />
            </div>

            <div>
              <label htmlFor="an-trigger" className="block text-xs font-semibold mb-1">
                Principal gatilho para beliscar
              </label>
              <select
                id="an-trigger"
                value={form.snackingTrigger}
                onChange={(e) =>
                  setForm({
                    ...form,
                    snackingTrigger: e.target.value as AnamneseData['snackingTrigger'],
                  })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold"
              >
                <option value="none">Não costumo beliscar</option>
                <option value="stress">Ansiedade / Estresse do trabalho</option>
                <option value="hunger">Fome real</option>
                <option value="habit">Hábito automático</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => goToStep(3)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar</span>
            </button>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => handleGeneratePlan(false)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Calculator className="w-4 h-4" />
                <span>Calcular Meu Plano Agora</span>
              </button>

              <button
                type="button"
                disabled={enhancingAi}
                onClick={() => {
                  if (!isPremium && onOpenPremium) {
                    onOpenPremium('Personalize suas Regras de Ouro e Trocas com IA no plano Premium');
                    return;
                  }
                  handleGeneratePlan(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {enhancingAi ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isPremium ? (
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Crown className="w-4 h-4 text-amber-400" />
                )}
                <span>
                  {isPremium ? 'Calcular + Personalizar com IA' : 'Personalizar com IA (Premium)'}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Step 5: Generated Plan & Transparent Mifflin-St Jeor Results */}
      {step === 5 && plan && (
        <div className="space-y-5">
          {aiMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{aiMessage}</span>
            </div>
          )}

          {appliedBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Metas, Presets Sociais e Blocos aplicados no seu Diário Hoje!</span>
            </div>
          )}

          {/* Transparent Calculation Card */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold focus:outline-none">
                  Cálculo Transparente (Mifflin-St Jeor) & Metas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {form.age} anos • {form.heightCm} cm • {form.currentWeightKg} kg → Meta{' '}
                  {form.goalWeightKg} kg
                  {plan.estimatedMonthsToGoal > 0 && ` (~${plan.estimatedMonthsToGoal} meses)`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleApply}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>
                  {isOnboarding
                    ? 'Concluir e Começar a Registrar Refeições'
                    : 'Aplicar Metas e Blocos no App'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-400">TMB (Basal)</div>
                <div className="text-lg font-extrabold mt-0.5">{plan.tmb} kcal</div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-400">
                  GET (×{plan.activityFactor})
                </div>
                <div className="text-lg font-extrabold mt-0.5">{plan.get} kcal</div>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Meta Diária
                </div>
                <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {plan.dailyKcal} kcal
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                  Hidratação Meta
                </div>
                <div className="text-lg font-extrabold text-sky-700 dark:text-sky-300 mt-0.5">
                  {(plan.waterTargetMl / 1000).toFixed(1)} L / dia
                </div>
              </div>
            </div>

            {/* Closed Math Audit */}
            <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span className="font-bold text-emerald-400">Auditoria Matemática (100% fechada):</span>
              <span>
                ({plan.proteinG}g P × 4) + ({plan.carbsG}g C × 4) + ({plan.fatG}g G × 9) ={' '}
                <strong>{plan.dailyKcal} kcal</strong>
              </span>
            </div>

            {/* Clinical Summary */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {plan.clinicalSummary}
                </p>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 mt-1">
                  Fibras ≥ {plan.fiberTargetG}g • Sódio ≤ {plan.sodiumTargetMg}mg • Colesterol ≤{' '}
                  {plan.cholesterolTargetMg}mg
                </p>
              </div>
            </div>
          </section>

          {/* Meal Sections Overview + Golden Rules */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold">Divisão das 4 Refeições (Sistema por Blocos)</h3>
              <div className="space-y-2">
                {plan.mealSections.map((sec) => (
                  <div
                    key={sec.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{sec.name}</span>
                      <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                        {sec.targetCalories} kcal ({sec.targetProtein}P / {sec.targetCarbs}C /{' '}
                        {sec.targetFat}G)
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{sec.selectionRule}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-bold">Suas 5 Regras de Ouro Pessoais</h3>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                {plan.goldenRules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
