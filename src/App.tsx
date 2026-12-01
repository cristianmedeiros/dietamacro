import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  ClipboardList,
  Cloud,
  Crown,
  Flame,
  Loader2,
  LogIn,
  Moon,
  Scale,
  Settings,
  Sun,
  Utensils,
} from 'lucide-react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import type {
  AnamneseData,
  AppState,
  DayLog,
  FoodItem,
  GeneratedPlan,
  GoalPreset,
  LoggedFoodItem,
  MealBlockOption,
  MealSectionId,
  SubscriptionInfo,
} from './types/dietamacro';
import {
  clearLocalState,
  createEmptyDayLog,
  createInitialState,
  getTodayIso,
  loadState,
  saveState,
} from './lib/storage';
import { auth, isFirebaseConfigured } from './lib/firebase';
import {
  FREE_SUBSCRIPTION,
  isPremiumActive,
  subscribeToSubscription,
} from './lib/billing';
import { identifyUser, resetAnalytics, trackEvent } from './lib/analytics';
import {
  readHealthDaySummary,
  writeNutritionToHealth,
  writeWaterToHealth,
} from './lib/healthSync';
import {
  saveCustomFoodToCloud,
  saveDayLogToCloud,
  saveUserProfileToCloud,
  subscribeToDayLog,
  syncUserOnSignIn,
} from './lib/cloudSync';
import { TodayView } from './components/TodayView';
import { AnamneseView } from './components/AnamneseView';
import { MeasuresGuideView } from './components/MeasuresGuideView';
import { ProgressView } from './components/ProgressView';
import { SettingsView } from './components/SettingsView';
import { OnboardingFlow } from './components/OnboardingFlow';
import { AddFoodModal } from './components/AddFoodModal';
import { AiScannerModal } from './components/AiScannerModal';
import { AuthModal } from './components/AuthModal';
import { PremiumModal } from './components/PremiumModal';

type TabId = 'today' | 'anamnese' | 'measures' | 'progress' | 'settings';

const NAV_ITEMS: { id: TabId; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'today', label: 'Hoje', icon: Utensils },
  { id: 'anamnese', label: 'Anamnese', icon: ClipboardList },
  { id: 'measures', label: 'Medidas', icon: Scale },
  { id: 'progress', label: 'Progresso', icon: BarChart3 },
  { id: 'settings', label: 'Ajustes', icon: Settings },
];

const MEAL_LABELS: Record<MealSectionId, string> = {
  breakfast: 'Café da Manhã',
  lunch: 'Almoço',
  snack: 'Lanche da Tarde',
  dinner: 'Jantar',
};

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIso());

  // Auth, Billing & Cloud Sync State
  const [authReady, setAuthReady] = useState<boolean>(() => !isFirebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo>(FREE_SUBSCRIPTION);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [premiumModalContext, setPremiumModalContext] = useState<string | null>(null);
  const isPremium = isPremiumActive(subscription);

  // Refs for clean async sync without stale closures
  const stateRef = useRef(state);
  const isHydratingRef = useRef(false);

  // Modals
  const [addFoodMeal, setAddFoodMeal] = useState<MealSectionId | null>(null);
  const [scannerMeal, setScannerMeal] = useState<MealSectionId | null>(null);

  // Persist state locally & keep ref updated
  useEffect(() => {
    stateRef.current = state;
    saveState(state);
  }, [state]);

  // Apply dark/light class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  // Listen to Firebase Auth state & restore session / sync on sign-in
  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setSyncStatus('local');
        setAuthReady(true);
        return;
      }

      identifyUser(nextUser.uid, { email: nextUser.email });
      setSyncStatus('syncing');
      isHydratingRef.current = true;
      try {
        const result = await syncUserOnSignIn(
          nextUser.uid,
          nextUser.email,
          nextUser.displayName,
          stateRef.current
        );
        setState(result.state);
        setSyncStatus('synced');
      } catch (err) {
        console.error('Erro ao sincronizar conta com Firestore:', err);
        setSyncStatus('error');
      } finally {
        setAuthReady(true);
        setTimeout(() => {
          isHydratingRef.current = false;
        }, 150);
      }
    });
    return () => unsub();
  }, []);

  // Real-time subscription for user's Premium billing entitlement
  useEffect(() => {
    if (!user) return;
    return subscribeToSubscription(user.uid, (nextSub) => {
      setSubscription(nextSub);
      if (isPremiumActive(nextSub)) {
        setPremiumModalContext(null);
      }
    });
  }, [user]);

  // Real-time subscription for currently viewed day when signed in & onboarded
  useEffect(() => {
    if (!user || !state.hasCompletedOnboarding) return;
    const unsub = subscribeToDayLog(user.uid, selectedDate, (remoteDay) => {
      isHydratingRef.current = true;
      setState((prev) => ({
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: remoteDay,
        },
      }));
      setTimeout(() => {
        isHydratingRef.current = false;
      }, 100);
    });
    return () => unsub();
  }, [user, selectedDate, state.hasCompletedOnboarding]);

  // Helper to sync profile fields to Firestore
  const pushProfile = (nextState: AppState) => {
    if (!user || isHydratingRef.current || !nextState.hasCompletedOnboarding) return;
    setSyncStatus('syncing');
    saveUserProfileToCloud(user.uid, user.email, user.displayName, nextState)
      .then(() => setSyncStatus('synced'))
      .catch((err) => {
        console.error('Erro ao salvar perfil no Firestore:', err);
        setSyncStatus('error');
      });
  };

  // Helper to sync a day log to Firestore
  const pushDay = (dayLog: DayLog) => {
    if (!user || isHydratingRef.current) return;
    setSyncStatus('syncing');
    saveDayLogToCloud(user.uid, dayLog)
      .then(() => setSyncStatus('synced'))
      .catch((err) => {
        console.error('Erro ao salvar dia no Firestore:', err);
        setSyncStatus('error');
      });
  };

  // Current Day Log
  const currentDayLog: DayLog =
    state.days[selectedDate] || createEmptyDayLog(selectedDate, state.activePresetId);

  const updateCurrentDay = (updater: (day: DayLog) => DayLog) => {
    setState((prev) => {
      const existing =
        prev.days[selectedDate] || createEmptyDayLog(selectedDate, prev.activePresetId);
      const updated = updater(existing);
      pushDay(updated);
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: updated,
        },
      };
    });
  };

  // Handlers
  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    trackEvent('tab_viewed', { tab });
  };

  const handleApplyPreset = (preset: GoalPreset) => {
    trackEvent('preset_switched', { preset_name: preset.name });
    setState((prev) => {
      const existing =
        prev.days[selectedDate] || createEmptyDayLog(selectedDate, preset.id);
      const updatedDay: DayLog = {
        ...existing,
        activePresetId: preset.id,
      };
      const nextState: AppState = {
        ...prev,
        activePresetId: preset.id,
        targets: {
          ...prev.targets,
          kcal: preset.kcal,
          p: preset.p,
          c: preset.c,
          f: preset.f,
          fiber: preset.fiberTarget ?? prev.targets.fiber,
          sodium: preset.sodiumTarget ?? prev.targets.sodium,
          waterMl: preset.waterTarget ?? prev.targets.waterMl,
        },
        days: {
          ...prev.days,
          [selectedDate]: updatedDay,
        },
      };
      pushProfile(nextState);
      pushDay(updatedDay);
      return nextState;
    });
  };

  const handleAddLoggedItem = (mealId: MealSectionId, item: LoggedFoodItem) => {
    const ratio = (item.currentQty || 0) / (item.baseQty || 1);
    writeNutritionToHealth(
      Math.round(item.baseKcal * ratio),
      Math.round(item.baseP * ratio * 10) / 10
    );
    updateCurrentDay((day) => ({
      ...day,
      meals: {
        ...day.meals,
        [mealId]: [...day.meals[mealId], item],
      },
    }));
  };

  const handleCommitScannedItems = (mealId: MealSectionId, items: LoggedFoodItem[]) => {
    const totalKcal = items.reduce((s, it) => s + it.baseKcal, 0);
    const totalP = items.reduce((s, it) => s + it.baseP, 0);
    writeNutritionToHealth(totalKcal, totalP);
    updateCurrentDay((day) => ({
      ...day,
      meals: {
        ...day.meals,
        [mealId]: [...day.meals[mealId], ...items],
      },
    }));
  };

  const handleUpdateItemQty = (mealId: MealSectionId, itemId: string, qty: number) => {
    updateCurrentDay((day) => ({
      ...day,
      meals: {
        ...day.meals,
        [mealId]: day.meals[mealId].map((it) =>
          it.id === itemId ? { ...it, currentQty: qty } : it
        ),
      },
    }));
  };

  const handleStepItemQty = (mealId: MealSectionId, itemId: string, delta: number) => {
    updateCurrentDay((day) => ({
      ...day,
      meals: {
        ...day.meals,
        [mealId]: day.meals[mealId].map((it) => {
          if (it.id !== itemId) return it;
          const step = it.step || (it.unit === 'g' ? 25 : 0.5);
          const next = Math.max(0, Math.round((it.currentQty + delta * step) * 100) / 100);
          return { ...it, currentQty: next };
        }),
      },
    }));
  };

  const handleRemoveItem = (mealId: MealSectionId, itemId: string) => {
    updateCurrentDay((day) => ({
      ...day,
      meals: {
        ...day.meals,
        [mealId]: day.meals[mealId].filter((it) => it.id !== itemId),
      },
    }));
  };

  const handleClearDay = () => {
    updateCurrentDay((day) => ({
      ...day,
      meals: { breakfast: [], lunch: [], snack: [], dinner: [] },
    }));
  };

  const handleAddWater = (ml: number) => {
    trackEvent('water_logged', { ml });
    writeWaterToHealth(ml);
    updateCurrentDay((day) => {
      const nextWater = Math.max(0, day.waterMl + ml);
      return {
        ...day,
        waterMl: nextWater,
        checklist: {
          ...day.checklist,
          aguaMeta: nextWater >= state.targets.waterMl,
        },
      };
    });
  };

  const handleToggleChecklist = (key: keyof DayLog['checklist']) => {
    updateCurrentDay((day) => ({
      ...day,
      checklist: {
        ...day.checklist,
        [key]: !day.checklist[key],
      },
    }));
  };

  const handleSaveCustomFood = (food: FoodItem) => {
    setState((prev) => ({
      ...prev,
      customFoods: [food, ...prev.customFoods],
    }));
    if (user) {
      saveCustomFoodToCloud(user.uid, food).catch((err) =>
        console.error('Erro ao salvar alimento personalizado:', err)
      );
    }
  };

  const handleSaveAndApplyPlan = (anamnese: AnamneseData, plan: GeneratedPlan) => {
    const primaryPreset = plan.goalPresets[0];
    if (!state.hasCompletedOnboarding) {
      trackEvent('onboarding_completed', {
        goal_type: anamnese.goalType,
        used_ai: plan.generatedBy === 'gemini-ai',
      });
    }
    setState((prev) => {
      const nextState: AppState = {
        ...prev,
        hasCompletedOnboarding: true,
        anamnese,
        generatedPlan: plan,
        goalPresets: plan.goalPresets,
        activePresetId: primaryPreset.id,
        targets: {
          ...prev.targets,
          kcal: plan.dailyKcal,
          p: plan.proteinG,
          c: plan.carbsG,
          f: plan.fatG,
          fiber: plan.fiberTargetG,
          sodium: plan.sodiumTargetMg,
          waterMl: plan.waterTargetMl,
        },
      };
      pushProfile(nextState);
      return nextState;
    });
    setActiveTab('today');
  };

  const handleSaveBlock = (block: MealBlockOption) => {
    setState((prev) => {
      if (!prev.generatedPlan) return prev;
      const exists = prev.generatedPlan.blocks.some((b) => b.id === block.id);
      const nextBlocks = exists
        ? prev.generatedPlan.blocks.map((b) => (b.id === block.id ? block : b))
        : [...prev.generatedPlan.blocks, block];
      const nextState: AppState = {
        ...prev,
        generatedPlan: {
          ...prev.generatedPlan,
          blocks: nextBlocks,
        },
      };
      pushProfile(nextState);
      return nextState;
    });
  };

  const handleDeleteBlock = (blockId: string) => {
    setState((prev) => {
      if (!prev.generatedPlan) return prev;
      const nextState: AppState = {
        ...prev,
        generatedPlan: {
          ...prev.generatedPlan,
          blocks: prev.generatedPlan.blocks.filter((b) => b.id !== blockId),
        },
      };
      pushProfile(nextState);
      return nextState;
    });
  };

  const openScannerOrPremium = (mealId: MealSectionId) => {
    if (!isPremium) {
      setPremiumModalContext('Desbloqueie o Scanner de Prato com Foto IA no DietaMacro Premium');
      return;
    }
    trackEvent('ai_scan_opened', { meal: mealId });
    setScannerMeal(mealId);
  };

  const handleSignOut = async () => {
    if (auth) {
      await signOut(auth);
    }
    resetAnalytics();
    setSubscription(FREE_SUBSCRIPTION);
    clearLocalState();
    setState(createInitialState());
    setActiveTab('today');
  };

  const userInitial = (user?.displayName || user?.email || 'U').charAt(0).toUpperCase();
  const isOnboarded = state.hasCompletedOnboarding;

  const recentFoods = useMemo(() => {
    const seen = new Set<string>();
    const list: LoggedFoodItem[] = [];
    const sortedDates = Object.keys(state.days).sort((a, b) => b.localeCompare(a));
    const mealOrder: MealSectionId[] = ['dinner', 'snack', 'lunch', 'breakfast'];

    for (const dateKey of sortedDates) {
      const day = state.days[dateKey];
      if (!day) continue;
      for (const mId of mealOrder) {
        const items = day.meals[mId] || [];
        for (let i = items.length - 1; i >= 0; i--) {
          const item = items[i];
          const norm = item.name.trim().toLowerCase();
          if (!seen.has(norm)) {
            seen.add(norm);
            list.push(item);
            if (list.length >= 30) return list;
          }
        }
      }
    }
    return list;
  }, [state.days]);

  if (!authReady) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 dark:bg-emerald-500/15 border border-slate-800 dark:border-emerald-500/30 flex items-center justify-center">
          <Flame className="w-6 h-6 text-emerald-400" />
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
          <span>Restaurando sua sessão...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 sm:pb-12 transition-colors">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-900 dark:bg-emerald-500/15 border border-slate-800 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight leading-none">
                Dieta<span className="text-emerald-600 dark:text-emerald-400">Macro</span>
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Macros & Comida Brasileira
              </p>
            </div>
          </div>

          {/* Desktop Navigation (shown only after onboarding) */}
          {isOnboarded && (
            <nav aria-label="Navegação principal" className="hidden md:flex items-center gap-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Quick Actions */}
          <div className="flex items-center gap-2">
            {isOnboarded && (
              <button
                type="button"
                onClick={() => openScannerOrPremium('lunch')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Foto IA</span>
                {!isPremium && <Crown className="w-3 h-3 text-amber-300" />}
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => {
                  if (isOnboarded) setActiveTab('settings');
                }}
                title={`Conectado: ${user.email || user.displayName}`}
                className="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt=""
                    className="w-6 h-6 rounded-lg object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-[11px] font-extrabold">
                    {userInitial}
                  </span>
                )}
                <Cloud
                  className={`w-3.5 h-3.5 ${
                    syncStatus === 'synced'
                      ? 'text-emerald-500'
                      : syncStatus === 'syncing'
                      ? 'text-amber-500 animate-pulse'
                      : 'text-rose-500'
                  }`}
                />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-500" />
                <span>Entrar</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Alternar tema"
              onClick={() =>
                setState((prev) => {
                  const nextState: AppState = {
                    ...prev,
                    theme: prev.theme === 'dark' ? 'light' : 'dark',
                  };
                  pushProfile(nextState);
                  return nextState;
                })
              }
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-500 cursor-pointer"
            >
              {state.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-5">
        {!isOnboarded ? (
          <OnboardingFlow
            user={user}
            anamnese={state.anamnese}
            geminiApiKey={state.geminiApiKey}
            onOpenAuth={() => setShowAuthModal(true)}
            onCompleteOnboarding={handleSaveAndApplyPlan}
          />
        ) : (
          <>
            {activeTab === 'today' && (
              <TodayView
                selectedDate={selectedDate}
                onChangeDate={setSelectedDate}
                dayLog={currentDayLog}
                targets={state.targets}
                goalPresets={state.goalPresets}
                mealSections={state.generatedPlan?.mealSections || []}
                onApplyPreset={handleApplyPreset}
                onUpdateItemQty={handleUpdateItemQty}
                onStepItemQty={handleStepItemQty}
                onRemoveItem={handleRemoveItem}
                onClearDay={handleClearDay}
                onAddWater={handleAddWater}
                onToggleChecklist={handleToggleChecklist}
                onOpenAddFood={(mealId) => setAddFoodMeal(mealId)}
                onOpenScanner={openScannerOrPremium}
              />
            )}

            {activeTab === 'anamnese' && (
              <AnamneseView
                user={user}
                anamnese={state.anamnese}
                currentPlan={state.generatedPlan}
                geminiApiKey={state.geminiApiKey}
                isPremium={isPremium}
                onOpenPremium={(ctx) =>
                  setPremiumModalContext(
                    ctx || 'Desbloqueie a personalização com IA no DietaMacro Premium'
                  )
                }
                onSaveAndApplyPlan={handleSaveAndApplyPlan}
              />
            )}

            {activeTab === 'measures' && <MeasuresGuideView />}

            {activeTab === 'progress' && (
              <ProgressView
                key={selectedDate}
                days={state.days}
                selectedDate={selectedDate}
                currentDayLog={currentDayLog}
                targets={{
                  kcal: state.targets.kcal,
                  p: state.targets.p,
                  steps: state.targets.steps,
                }}
                currentWeightKg={state.anamnese.currentWeightKg}
                goalWeightKg={state.anamnese.goalWeightKg}
                fasting={state.fasting}
                onUpdateDayMetrics={({ weightKg, steps }) =>
                  updateCurrentDay((day) => ({
                    ...day,
                    weightKg: weightKg ?? day.weightKg,
                    steps: steps ?? day.steps,
                  }))
                }
                onUpdateFasting={(fasting) =>
                  setState((prev) => {
                    const nextState: AppState = { ...prev, fasting };
                    pushProfile(nextState);
                    return nextState;
                  })
                }
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                state={state}
                user={user}
                subscription={subscription}
                syncStatus={syncStatus}
                onOpenAuth={() => setShowAuthModal(true)}
                onOpenPremium={() =>
                  setPremiumModalContext('Desbloqueie Foto IA e recursos de IA por R$ 19,90/mês')
                }
                onSyncHealthConnect={async () => {
                  const synced = await readHealthDaySummary(selectedDate);
                  updateCurrentDay((day) => ({
                    ...day,
                    steps: synced.steps > 0 ? synced.steps : day.steps,
                    weightKg: synced.weightKg ?? day.weightKg,
                  }));
                  return synced;
                }}
                onSignOut={handleSignOut}
                onUpdateTargets={(targets) =>
                  setState((prev) => {
                    const nextState: AppState = { ...prev, targets };
                    pushProfile(nextState);
                    return nextState;
                  })
                }
                onUpdateGeminiKey={(geminiApiKey) => setState((prev) => ({ ...prev, geminiApiKey }))}
                onToggleTheme={() =>
                  setState((prev) => {
                    const nextState: AppState = {
                      ...prev,
                      theme: prev.theme === 'dark' ? 'light' : 'dark',
                    };
                    pushProfile(nextState);
                    return nextState;
                  })
                }
                onImportState={(nextState) => {
                  const imported = { ...nextState, hasCompletedOnboarding: true };
                  setState(imported);
                  pushProfile(imported);
                }}
                onResetAll={() => {
                  clearLocalState();
                  setState(createInitialState());
                  setActiveTab('today');
                }}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation (shown only after onboarding) */}
      {isOnboarded && (
        <nav
          aria-label="Navegação mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 pt-1.5 safe-bottom"
        >
          <div className="grid grid-cols-5 gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Modals */}
      {addFoodMeal && (
        <AddFoodModal
          open={true}
          mealId={addFoodMeal}
          mealLabel={MEAL_LABELS[addFoodMeal]}
          mealBlocks={state.generatedPlan?.blocks || []}
          customFoods={state.customFoods}
          recentFoods={recentFoods}
          onClose={() => setAddFoodMeal(null)}
          onAddLoggedItem={handleAddLoggedItem}
          onSaveCustomFood={handleSaveCustomFood}
          onSaveBlock={handleSaveBlock}
          onDeleteBlock={handleDeleteBlock}
        />
      )}

      {scannerMeal && (
        <AiScannerModal
          open={true}
          initialMealId={scannerMeal}
          user={user}
          isPremium={isPremium}
          apiKey={state.geminiApiKey}
          onUpdateApiKey={(geminiApiKey) => setState((prev) => ({ ...prev, geminiApiKey }))}
          onClose={() => setScannerMeal(null)}
          onCommitItems={handleCommitScannedItems}
        />
      )}

      {showAuthModal && (
        <AuthModal open={true} onClose={() => setShowAuthModal(false)} />
      )}

      {premiumModalContext !== null && (
        <PremiumModal
          open={true}
          user={user}
          subscription={subscription}
          featureContext={premiumModalContext}
          onClose={() => setPremiumModalContext(null)}
          onOpenAuth={() => setShowAuthModal(true)}
        />
      )}
    </div>
  );
}
