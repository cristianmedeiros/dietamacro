export type MealSectionId = 'breakfast' | 'lunch' | 'snack' | 'dinner';

export type FoodCategory =
  | 'Proteína'
  | 'Carboidrato'
  | 'Leguminosa'
  | 'Gordura Boa'
  | 'Fruta'
  | 'Laticínio'
  | 'Verdura/Legume'
  | 'Fim de Semana'
  | 'Personalizado';

export interface FoodItem {
  id: string;
  name: string;
  category: FoodCategory;
  baseQty: number;
  unit: string;
  step: number;
  householdMeasure?: string;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber?: number;
  sodium?: number; // mg
  cholesterol?: number; // mg
  source?: 'TACO' | 'Plano' | 'OpenFoodFacts' | 'Custom';
}

export interface LoggedFoodItem {
  id: string;
  name: string;
  baseQty: number;
  unit: string;
  step: number;
  householdMeasure?: string;
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseF: number;
  baseFiber?: number;
  baseSodium?: number;
  currentQty: number;
  blockTag?: string;
}

export interface GoalPreset {
  id: string;
  name: string;
  desc: string;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiberTarget?: number;
  sodiumTarget?: number;
  waterTarget?: number; // ml
  alcoholBufferKcal?: number;
}

export type GoalMode = 'cut' | 'bulk' | 'recomp' | 'habits';

export type LoggingConfidence = 'precise' | 'estimated' | 'incomplete';

export type WorkoutCategory = 'strength' | 'cardio' | 'mixed';

export interface HealthWorkoutSummary {
  id?: string;
  type: string;
  category: WorkoutCategory;
  durationMin: number;
  caloriesKcal?: number;
  distanceMeters?: number;
  startDate: string;
  endDate: string;
  sourceName?: string;
}

export interface SleepStageBreakdown {
  deepMinutes: number;
  remMinutes: number;
  lightMinutes: number;
  awakeMinutes: number;
}

export interface DayHealthSnapshot {
  syncedAt: string;
  steps?: number;
  activeCaloriesKcal?: number;
  totalCaloriesKcal?: number;
  sleepMinutes?: number;
  sleepStages?: SleepStageBreakdown;
  restingHeartRateBpm?: number;
  avgHeartRateBpm?: number;
  hrvMs?: number;
  weightKg?: number;
  bodyFatPercent?: number;
  leanMassKg?: number;
  workouts: HealthWorkoutSummary[];
}

export interface DailyBriefData {
  date: string;
  generatedAt: string;
  source: 'ai' | 'deterministic';
  headline: string;
  summary: string;
  nextAction: string;
  signals: string[];
  fingerprint: string;
}

export interface DayAdjustment {
  deltaKcal: number;
  note: string;
  createdAt: string;
}

export interface UsualMealItem {
  name: string;
  grams: number;
  kcal: number;
  p: number;
  c: number;
  f: number;
  fiber?: number;
  sodium?: number;
}

export interface UsualMealMemory {
  id: string;
  label: string;
  mealSection: MealSectionId;
  items: UsualMealItem[];
  usageCount: number;
  lastUsedAt: string;
}

export interface CoachMemoryNote {
  id: string;
  date: string;
  text: string;
}

export interface PersonalMemory {
  usualMeals: UsualMealMemory[];
  preferences: string[];
  patterns: string[];
  coachNotes: CoachMemoryNote[];
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  activePresetId: string;
  meals: Record<MealSectionId, LoggedFoodItem[]>;
  waterMl: number;
  steps: number;
  weightKg?: number;
  checklist: {
    shotMatinal: boolean;
    creatina: boolean;
    treino: boolean;
    aguaMeta: boolean;
  };
  health?: DayHealthSnapshot;
  loggingConfidence?: LoggingConfidence;
  dayAdjustment?: DayAdjustment;
}

export interface BlockIngredient {
  id: string;
  name: string;
  baseQty: number;
  unit: string;
  currentQty: number;
  baseKcal: number;
  baseP: number;
  baseC: number;
  baseF: number;
  baseFiber?: number;
  baseSodium?: number;
}

export interface MealBlockOption {
  id: string;
  mealSection: MealSectionId | 'weekend';
  block: string; // e.g., 'Base Fixa', 'Bloco A', 'Bloco B', 'Bloco C', 'Bloco D'
  name: string;
  portion: string;
  baseQty: number;
  unit: string;
  householdMeasure: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sodium?: number;
  ingredients?: BlockIngredient[];
}

export interface MealSectionTarget {
  id: MealSectionId;
  name: string;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  selectionRule: string;
}

export type WeekdayId =
  | 'segunda'
  | 'terca'
  | 'quarta'
  | 'quinta'
  | 'sexta'
  | 'sabado'
  | 'domingo';

export interface AlcoholScheduleEntry {
  id: string;
  weekday: WeekdayId;
  kcal: number;
}

export interface AnamneseData {
  // Seção 1: Dados Físicos, Saúde e Objetivos
  name: string;
  age: number;
  sex: 'male' | 'female';
  heightCm: number;
  currentWeightKg: number;
  goalWeightKg: number;
  goalType: 'cut' | 'maintain' | 'bulk';
  pace: 'sustainable' | 'moderate' | 'aggressive';
  clinicalConditions: string[]; // e.g., 'Colesterol alto', 'Hipertensão', 'Resistência à insulina', 'Gastrite'
  clinicalNotes: string;

  // Seção 2: Estilo de Vida e Rotina
  workActivity: 'sedentary' | 'light' | 'moderate' | 'active';
  strengthSessionsPerWeek: number;
  cardioSessionsPerWeek: number;
  cardioAvgMinutes: number;
  sleepHours: string;
  sleepQuality: 'rested' | 'tired';
  stressLevel: 'low' | 'moderate' | 'high';
  consumesAlcohol: boolean;
  alcoholDetails: string;
  alcoholSchedules: AlcoholScheduleEntry[];

  // Seção 3: Preferências, Restrições e Logística
  favoriteFoods: string;
  hatedFoods: string;
  cookingLogistics: 'quick' | 'everyday_simple' | 'meal_prep' | 'elaborate';
  budget: 'economic' | 'moderate' | 'flexible';
  supplements: string[]; // e.g., ['Creatina', 'Shot Matinal']
  wantsExtraSupplements: boolean;

  // Seção 4: Beliscos, Lanches e Alergias
  allergies: string[];
  allergyNotes: string;
  currentSnacks: string;
  snackingTrigger: 'none' | 'hunger' | 'stress' | 'habit';
  snackTastePreference: 'sweet' | 'savory' | 'both';
  nightSnacking: boolean;
}

export interface GeneratedPlan {
  generatedAt: string;
  generatedBy: 'offline-engine' | 'gemini-ai';
  tmb: number;
  activityFactor: number;
  activityLabel: string;
  get: number;
  dailyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterTargetMl: number;
  fiberTargetG: number;
  sodiumTargetMg: number;
  cholesterolTargetMg: number;
  estimatedMonthsToGoal: number;
  goalPresets: GoalPreset[];
  mealSections: MealSectionTarget[];
  blocks: MealBlockOption[];
  goldenRules: string[];
  snackSwaps: { title: string; description: string; macros: string }[];
  clinicalSummary: string;
}

export type SubscriptionStatus = 'inactive' | 'pending' | 'active' | 'overdue' | 'canceled';

export interface SubscriptionInfo {
  status: SubscriptionStatus;
  plan: 'free' | 'premium_monthly';
  priceBrl: number;
  provider?: 'asaas';
  billingType?: 'PIX' | 'CREDIT_CARD' | 'BOLETO' | 'UNDEFINED';
  asaasSubscriptionId?: string;
  nextDueDate?: string;
  invoiceUrl?: string;
  updatedAt?: string;
}

export interface FastingState {
  isActive: boolean;
  windowLabel: '14:10' | '16:8' | '18:6' | '20:4' | 'custom';
  targetHours: number;
  startedAt: string | null; // ISO
  streakCount: number;
  completedSessions: { startedAt: string; endedAt: string; durationHours: number }[];
}

export interface NotificationPreferences {
  enabled: boolean;
  morningBrief: boolean;
  morningTime: string; // HH:MM
  afternoonGap: boolean;
  afternoonTime: string; // HH:MM
  eveningCheckin: boolean;
  eveningTime: string; // HH:MM
  postWorkout: boolean;
  weeklySunday: boolean;
  weeklyTime: string; // HH:MM
}

export interface WeeklyCheckinRecord {
  weekKey: string; // YYYY-MM-DD (Monday of that week)
  reviewedAt: string;
  action: 'applied' | 'kept';
  previousKcal: number;
  appliedKcal: number;
  deltaKcal: number;
  summary: string;
}

export interface AppState {
  version: string;
  hasCompletedOnboarding: boolean;
  theme: 'light' | 'dark';
  geminiApiKey: string;
  activePresetId: string;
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
  anamnese: AnamneseData;
  generatedPlan: GeneratedPlan | null;
  customFoods: FoodItem[];
  days: Record<string, DayLog>;
  fasting: FastingState;
  goalMode: GoalMode;
  autoFlexEnabled: boolean;
  dailyBriefs: Record<string, DailyBriefData>;
  personalMemory: PersonalMemory;
  notifications: NotificationPreferences;
  weeklyCheckins: WeeklyCheckinRecord[];
}
