import type {
  AnamneseData,
  GeneratedPlan,
  GoalPreset,
  MealBlockOption,
  MealSectionTarget,
  WeekdayId,
} from '../types/dietamacro';

export const WEEKDAY_LABELS: Record<WeekdayId, string> = {
  segunda: 'Segunda-feira',
  terca: 'Terça-feira',
  quarta: 'Quarta-feira',
  quinta: 'Quinta-feira',
  sexta: 'Sexta-feira',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

export const EMPTY_ANAMNESE: AnamneseData = {
  name: '',
  age: 0,
  sex: 'male',
  heightCm: 0,
  currentWeightKg: 0,
  goalWeightKg: 0,
  goalType: 'cut',
  pace: 'sustainable',
  clinicalConditions: [],
  clinicalNotes: '',

  workActivity: 'sedentary',
  strengthSessionsPerWeek: 0,
  cardioSessionsPerWeek: 0,
  cardioAvgMinutes: 0,
  sleepHours: '',
  sleepQuality: 'rested',
  stressLevel: 'moderate',
  consumesAlcohol: false,
  alcoholDetails: '',
  alcoholSchedules: [],

  favoriteFoods: '',
  hatedFoods: '',
  cookingLogistics: 'everyday_simple',
  budget: 'moderate',
  supplements: [],
  wantsExtraSupplements: false,

  allergies: [],
  allergyNotes: '',
  currentSnacks: '',
  snackingTrigger: 'none',
  snackTastePreference: 'both',
  nightSnacking: false,
};

function computeActivityFactor(data: AnamneseData): { factor: number; label: string } {
  const totalSessions = data.strengthSessionsPerWeek + data.cardioSessionsPerWeek;
  const baseMap = {
    sedentary: 1.2,
    light: 1.32,
    moderate: 1.45,
    active: 1.6,
  };
  let factor = baseMap[data.workActivity];

  if (totalSessions >= 7) factor = Math.max(factor, 1.55);
  else if (totalSessions >= 4) factor = Math.max(factor, 1.45);
  else if (totalSessions >= 2) factor = Math.max(factor, 1.375);

  if (data.workActivity !== 'sedentary' && totalSessions >= 5) {
    factor = Math.min(1.75, factor + 0.12);
  }

  const label =
    factor >= 1.65
      ? 'Muito Ativo'
      : factor >= 1.5
      ? 'Moderadamente Ativo (Trabalho + Treinos)'
      : factor >= 1.35
      ? 'Levemente Ativo'
      : 'Sedentário';

  return { factor: Math.round(factor * 1000) / 1000, label };
}

export function generateBrazilianPlanOffline(data: AnamneseData): GeneratedPlan {
  // 1. Mifflin-St Jeor TMB
  const tmbRaw =
    10 * data.currentWeightKg +
    6.25 * data.heightCm -
    5 * data.age +
    (data.sex === 'male' ? 5 : -161);
  const tmb = Math.round(tmbRaw * 10) / 10;

  // 2. Activity Factor & GET
  const { factor: activityFactor, label: activityLabel } = computeActivityFactor(data);
  const get = Math.round(tmb * activityFactor);

  // 3. Target Daily Calories
  let delta = 0;
  if (data.goalType === 'cut') {
    delta = data.pace === 'aggressive' ? -650 : data.pace === 'moderate' ? -550 : -500;
  } else if (data.goalType === 'bulk') {
    delta = data.pace === 'aggressive' ? 450 : 300;
  }
  const minSafeKcal = data.sex === 'male' ? 1500 : 1250;
  const rawDailyKcal = Math.max(minSafeKcal, get + delta);

  // 4. Macros (Closed Math: 4P + 4C + 9F)
  const proteinPerKg = data.goalType === 'cut' ? 2.0 : 1.85;
  const fatPerKg = data.clinicalConditions.some((c) => /colesterol/i.test(c)) ? 0.85 : 0.9;
  const proteinG = Math.round(data.currentWeightKg * proteinPerKg);
  const fatG = Math.round(data.currentWeightKg * Math.min(0.9, fatPerKg));
  const remainingKcal = Math.max(240, rawDailyKcal - proteinG * 4 - fatG * 9);
  const carbsG = Math.round(remainingKcal / 4);
  const dailyKcal = proteinG * 4 + carbsG * 4 + fatG * 9;

  // 5. Hydration & Clinical Targets
  const hasCardioOrStrength = data.strengthSessionsPerWeek + data.cardioSessionsPerWeek >= 3;
  const waterTargetMl = Math.round((data.currentWeightKg * 35 + (hasCardioOrStrength ? 500 : 0)) / 100) * 100;
  const hasHypertension = data.clinicalConditions.some((c) => /hipertens/i.test(c));
  const hasCholesterol = data.clinicalConditions.some((c) => /colesterol/i.test(c));
  const sodiumTargetMg = hasHypertension ? 2000 : 2300;
  const fiberTargetG = hasCholesterol ? 32 : 28;
  const cholesterolTargetMg = hasCholesterol ? 200 : 300;

  // Timeline estimate
  const weightDiff = Math.abs(data.currentWeightKg - data.goalWeightKg);
  const monthlyLoss = data.goalType === 'cut' ? (Math.abs(delta) * 30) / 7700 : 1.5;
  const estimatedMonthsToGoal = weightDiff > 0 ? Math.max(1, Math.round(weightDiff / Math.max(0.5, monthlyLoss))) : 0;

  // 6. Goal Presets (including Weekend Alcohol Buffers if enabled)
  const goalPresets: GoalPreset[] = [
    {
      id: 'preset_padrao',
      name:
        data.goalType === 'cut'
          ? 'Cutting Padrão (Seg–Qui e Sáb)'
          : data.goalType === 'bulk'
          ? 'Superávit Limpo (Padrão)'
          : 'Manutenção Equilibrada',
      desc: `Meta calculada via Mifflin-St Jeor (GET ${get} kcal)`,
      kcal: dailyKcal,
      p: proteinG,
      c: carbsG,
      f: fatG,
      fiberTarget: fiberTargetG,
      sodiumTarget: sodiumTargetMg,
      waterTarget: waterTargetMl,
    },
  ];

  if (data.consumesAlcohol && Array.isArray(data.alcoholSchedules)) {
    data.alcoholSchedules.forEach((entry, idx) => {
      if (!entry.kcal || entry.kcal <= 0) return;
      const dayLabel = WEEKDAY_LABELS[entry.weekday] || entry.weekday;
      const foodKcal = Math.max(1200, dailyKcal - entry.kcal);
      const pAdj = Math.round(proteinG * 0.94);
      const fAdj = Math.round(fatG * 0.78);
      const cAdj = Math.max(50, Math.round((foodKcal - pAdj * 4 - fAdj * 9) / 4));
      goalPresets.push({
        id: `preset_social_${entry.weekday}_${idx}`,
        name: `${dayLabel} Social`,
        desc: `Reserva ${entry.kcal} kcal para bebidas mantendo proteína alta`,
        kcal: pAdj * 4 + cAdj * 4 + fAdj * 9,
        p: pAdj,
        c: cAdj,
        f: fAdj,
        fiberTarget: fiberTargetG,
        sodiumTarget: sodiumTargetMg,
        waterTarget: waterTargetMl + 400,
        alcoholBufferKcal: entry.kcal,
      });
    });
  }

  // 7. Scale factor relative to 2263 kcal reference plan
  const scale = Math.max(0.65, Math.min(1.45, dailyKcal / 2263));
  const sc = (val: number) => Math.round(val * scale);
  const scG = (grams: number) => Math.max(10, Math.round((grams * scale) / 5) * 5);

  const hasLactoseAllergy = data.allergies.some((a) => /lactose|leite/i.test(a));
  const hasGlutenAllergy = data.allergies.some((a) => /gl[uú]ten|trigo/i.test(a));

  // 8. Meal Sections
  const mealSections: MealSectionTarget[] = [
    {
      id: 'breakfast',
      name: 'Café da Manhã',
      targetCalories: Math.round(dailyKcal * 0.215),
      targetProtein: Math.round(proteinG * 0.2),
      targetCarbs: Math.round(carbsG * 0.21),
      targetFat: Math.round(fatG * 0.24),
      selectionRule: 'Base Fixa + 1 item do Bloco A + 1 item do Bloco B',
    },
    {
      id: 'lunch',
      name: 'Almoço',
      targetCalories: Math.round(dailyKcal * 0.315),
      targetProtein: Math.round(proteinG * 0.34),
      targetCarbs: Math.round(carbsG * 0.33),
      targetFat: Math.round(fatG * 0.28),
      selectionRule: '1 item Bloco A + 1 Bloco B + 1 Bloco C + Bloco D Fixo',
    },
    {
      id: 'snack',
      name: 'Lanche da Tarde',
      targetCalories: Math.round(dailyKcal * 0.165),
      targetProtein: Math.round(proteinG * 0.14),
      targetCarbs: Math.round(carbsG * 0.23),
      targetFat: Math.round(fatG * 0.12),
      selectionRule: '1 item do Bloco A + 1 item do Bloco B',
    },
    {
      id: 'dinner',
      name: 'Jantar',
      targetCalories: Math.round(dailyKcal * 0.305),
      targetProtein: Math.round(proteinG * 0.32),
      targetCarbs: Math.round(carbsG * 0.23),
      targetFat: Math.round(fatG * 0.36),
      selectionRule: '1 item Bloco A + 1 Bloco B + C-Base + 1 C-Extra',
    },
  ];

  // 9. Brazilian Meal Blocks (Adapted for allergies & without unwanted Whey)
  const blocks: MealBlockOption[] = [
    // Café da Manhã
    {
      id: 'bf_base',
      mealSection: 'breakfast',
      block: 'Base Fixa',
      name: hasLactoseAllergy
        ? 'Café Preto + Creatina'
        : 'Café c/ Leite Desnatado + Creatina',
      portion: hasLactoseAllergy ? '200 ml café + 5g creatina' : '150 ml leite + 5g creatina',
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '1 xícara média + 1 dose',
      calories: hasLactoseAllergy ? 5 : 53,
      protein: hasLactoseAllergy ? 0 : 5,
      carbs: hasLactoseAllergy ? 1 : 8,
      fat: 0,
    },
    {
      id: 'bf_a1',
      mealSection: 'breakfast',
      block: 'Bloco A',
      name: hasLactoseAllergy
        ? '[A1] 3 Ovos Mexidos + 2 Claras'
        : '[A1] Ovos Inteiros + Queijo Minas Frescal',
      portion: hasLactoseAllergy ? '3 ovos + 2 claras' : `3 ovos + ${scG(45)}g queijo`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: hasLactoseAllergy ? '5 ovos (2 s/ gema)' : '3 ovos + 2 fatias médias',
      calories: sc(270),
      protein: sc(26),
      carbs: 1,
      fat: sc(18),
    },
    {
      id: 'bf_a2',
      mealSection: 'breakfast',
      block: 'Bloco A',
      name: hasLactoseAllergy
        ? '[A2] Frango Desfiado no Azeite + 1 Ovo'
        : '[A2] Ovos + Queijo Minas + Iogurte Desnatado',
      portion: hasLactoseAllergy ? `${scG(80)}g frango + 1 ovo` : '2 ovos + 45g queijo + 170g iogurte',
      baseQty: 1,
      unit: 'porção',
      householdMeasure: hasLactoseAllergy ? '3,5 col. sopa + 1 ovo' : '2 ovos + 2 fatias + 1 pote',
      calories: sc(275),
      protein: sc(26),
      carbs: hasLactoseAllergy ? 1 : sc(8),
      fat: sc(15),
    },
    {
      id: 'bf_a3',
      mealSection: 'breakfast',
      block: 'Bloco A',
      name: '[A3] Frango Desfiado no Azeite + Queijo Minas',
      portion: `${scG(70)}g frango + 8ml azeite + ${scG(40)}g queijo`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '3 col. sopa + 2 fatias',
      calories: sc(272),
      protein: sc(28),
      carbs: 1,
      fat: sc(17),
    },
    {
      id: 'bf_b1',
      mealSection: 'breakfast',
      block: 'Bloco B',
      name: hasGlutenAllergy
        ? '[B1] Tapioca c/ Aveia + Fruta Média'
        : '[B1] Pão de Forma Integral + Fruta Média',
      portion: hasGlutenAllergy ? `${scG(50)}g goma + 100g fruta` : `${scG(50)}g pão + 100g fruta`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: hasGlutenAllergy ? '2,5 col. goma + 1 fruta' : '2 fatias + 1 fruta média',
      calories: sc(161),
      protein: sc(5),
      carbs: sc(31),
      fat: 2,
      fiber: 5,
    },
    {
      id: 'bf_b2',
      mealSection: 'breakfast',
      block: 'Bloco B',
      name: '[B2] Aveia em Flocos + Banana Prata',
      portion: `${scG(40)}g aveia + 80g banana`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '3 col. sopa cheias + 1 banana',
      calories: sc(166),
      protein: sc(6),
      carbs: sc(31),
      fat: 2,
      fiber: 5.5,
    },
    {
      id: 'bf_b3',
      mealSection: 'breakfast',
      block: 'Bloco B',
      name: '[B3] Tapioca c/ Aveia em Flocos',
      portion: `${scG(50)}g goma + 15g aveia`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '2,5 col. goma + 1 col. cheia aveia',
      calories: sc(165),
      protein: 3,
      carbs: sc(34),
      fat: 2,
      fiber: 2.5,
    },

    // Almoço
    {
      id: 'ln_a1',
      mealSection: 'lunch',
      block: 'Bloco A',
      name: '[A1] Peito de Frango Grelhado / Desfiado',
      portion: `${scG(165)}g`,
      baseQty: scG(165),
      unit: 'g',
      householdMeasure: '1,5 palma ou 7 col. sopa cheias',
      calories: sc(264),
      protein: sc(51),
      carbs: 0,
      fat: sc(6),
    },
    {
      id: 'ln_a2',
      mealSection: 'lunch',
      block: 'Bloco A',
      name: '[A2] Carne Bovina Magra (Patinho / Alcatra)',
      portion: `${scG(165)}g`,
      baseQty: scG(165),
      unit: 'g',
      householdMeasure: '1,5 palma ou 7 col. sopa cheias',
      calories: sc(284),
      protein: sc(50),
      carbs: 0,
      fat: sc(9),
    },
    {
      id: 'ln_a3',
      mealSection: 'lunch',
      block: 'Bloco A',
      name: '[A3] Lombo ou Filé Mignon Suíno Grelhado',
      portion: `${scG(170)}g`,
      baseQty: scG(170),
      unit: 'g',
      householdMeasure: '1,5 palma (2 fatias grossas)',
      calories: sc(276),
      protein: sc(49),
      carbs: 0,
      fat: sc(9),
    },
    {
      id: 'ln_a4',
      mealSection: 'lunch',
      block: 'Bloco A',
      name: '[A4] Filé de Tilápia / Merluza Grelhado',
      portion: `${scG(200)}g`,
      baseQty: scG(200),
      unit: 'g',
      householdMeasure: '2 filés médios (2 palmas rasas)',
      calories: sc(253),
      protein: sc(52),
      carbs: 0,
      fat: sc(5),
    },
    {
      id: 'ln_b1',
      mealSection: 'lunch',
      block: 'Bloco B',
      name: '[B1] Arroz Branco ou Integral Cozido',
      portion: `${scG(140)}g`,
      baseQty: scG(140),
      unit: 'g',
      householdMeasure: '5 col. sopa cheias (1 punho)',
      calories: sc(173),
      protein: sc(4),
      carbs: sc(38),
      fat: 1,
      fiber: 3,
    },
    {
      id: 'ln_b2',
      mealSection: 'lunch',
      block: 'Bloco B',
      name: '[B2] Batata Inglesa Cozida / Airfryer / Purê',
      portion: `${scG(200)}g`,
      baseQty: scG(200),
      unit: 'g',
      householdMeasure: '2 médias ou 5 col. sopa cheias',
      calories: sc(173),
      protein: sc(4),
      carbs: sc(38),
      fat: 1,
      fiber: 3,
    },
    {
      id: 'ln_b3',
      mealSection: 'lunch',
      block: 'Bloco B',
      name: '[B3] Mandioca, Mandioquinha ou Batata-Doce',
      portion: `${scG(135)}g`,
      baseQty: scG(135),
      unit: 'g',
      householdMeasure: '3 pedaços médios ou 4 col. sopa',
      calories: sc(171),
      protein: 2,
      carbs: sc(39),
      fat: 1,
      fiber: 2.5,
    },
    {
      id: 'ln_c1',
      mealSection: 'lunch',
      block: 'Bloco C',
      name: '[C1] Feijão Carioca ou Preto (50% grão/caldo)',
      portion: `${scG(140)}g`,
      baseQty: scG(140),
      unit: 'g',
      householdMeasure: '1 concha média cheia',
      calories: sc(113),
      protein: sc(7),
      carbs: sc(19),
      fat: 1,
      fiber: 11,
    },
    {
      id: 'ln_c2',
      mealSection: 'lunch',
      block: 'Bloco C',
      name: '[C2] Lentilha Cozida',
      portion: `${scG(100)}g`,
      baseQty: scG(100),
      unit: 'g',
      householdMeasure: '4 col. sopa cheias',
      calories: sc(116),
      protein: sc(9),
      carbs: sc(20),
      fat: 0,
      fiber: 8,
    },
    {
      id: 'ln_d_base',
      mealSection: 'lunch',
      block: 'Bloco D',
      name: '[Fixo] Salada de Folhas + Legumes + Azeite',
      portion: '100g legumes + 13 ml azeite',
      baseQty: 1,
      unit: 'prato',
      householdMeasure: 'Folhas livres + 4 col. legumes + 1 col. sopa azeite',
      calories: 157,
      protein: 2,
      carbs: 8,
      fat: 13,
      fiber: 4,
    },

    // Lanche da Tarde
    {
      id: 'sn_a1',
      mealSection: 'snack',
      block: 'Bloco A',
      name: hasLactoseAllergy
        ? '[A1] 3 Ovos Cozidos ou Mexidos'
        : '[A1] Iogurte Desnatado + 2 Ovos + Queijo Minas',
      portion: hasLactoseAllergy ? '150g ovos' : '170g iogurte + 2 ovos + 20g queijo',
      baseQty: 1,
      unit: 'porção',
      householdMeasure: hasLactoseAllergy ? '3 ovos médios' : '1 pote + 2 ovos + 1 fatia fina',
      calories: sc(201),
      protein: sc(22),
      carbs: hasLactoseAllergy ? 2 : 6,
      fat: sc(10),
    },
    {
      id: 'sn_a2',
      mealSection: 'snack',
      block: 'Bloco A',
      name: '[A2] Frango, Patinho ou Atum + Requeijão Light',
      portion: `${scG(70)}g proteína + 15g requeijão`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '3 col. sopa cheias + 1 col. sopa rasa',
      calories: sc(159),
      protein: sc(24),
      carbs: 1,
      fat: sc(6),
    },
    {
      id: 'sn_b1',
      mealSection: 'snack',
      block: 'Bloco B',
      name: '[B1] Bolo Caseiro Simples + Fruta Média',
      portion: '50g bolo + 120g fruta',
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '1 fatia pequena + 1 fruta média',
      calories: sc(192),
      protein: 4,
      carbs: sc(40),
      fat: 2,
      fiber: 3,
    },
    {
      id: 'sn_b2',
      mealSection: 'snack',
      block: 'Bloco B',
      name: '[B2] Banana Prata (ou Mamão) + Aveia em Flocos',
      portion: '100g banana + 30g aveia',
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '1 banana grande + 2 col. sopa cheias',
      calories: sc(190),
      protein: 5,
      carbs: sc(38),
      fat: 2,
      fiber: 5,
    },

    // Jantar
    {
      id: 'dn_a1',
      mealSection: 'dinner',
      block: 'Bloco A',
      name: '[A1] Peito de Frango / Lombo Suíno / Tilápia',
      portion: `${scG(175)}g`,
      baseQty: scG(175),
      unit: 'g',
      householdMeasure: '1,5 palma ou 7 col. sopa cheias',
      calories: sc(280),
      protein: sc(52),
      carbs: 0,
      fat: sc(8),
    },
    {
      id: 'dn_a2',
      mealSection: 'dinner',
      block: 'Bloco A',
      name: '[A2] Patinho (Moído/Hambúrguer) ou Alcatra',
      portion: `${scG(175)}g`,
      baseQty: scG(175),
      unit: 'g',
      householdMeasure: '1,5 palma ou 7 col. sopa cheias',
      calories: sc(297),
      protein: sc(52),
      carbs: 0,
      fat: sc(9),
    },
    {
      id: 'dn_a3',
      mealSection: 'dinner',
      block: 'Bloco A',
      name: '[A3] Misto: Patinho ou Frango + 2 Ovos Mexidos',
      portion: `${scG(120)}g carne + 2 ovos`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '5 col. sopa carne + 2 ovos',
      calories: sc(313),
      protein: sc(49),
      carbs: 1,
      fat: sc(12),
    },
    {
      id: 'dn_b1',
      mealSection: 'dinner',
      block: 'Bloco B',
      name: '[B1] Arroz Cozido + Feijão Reduzido',
      portion: `${scG(100)}g arroz + ${scG(70)}g feijão`,
      baseQty: 1,
      unit: 'porção',
      householdMeasure: '3,5 col. arroz + 1/2 concha feijão',
      calories: sc(173),
      protein: 5,
      carbs: sc(36),
      fat: 1,
      fiber: 6,
    },
    {
      id: 'dn_b2',
      mealSection: 'dinner',
      block: 'Bloco B',
      name: '[B2] Batata / Purê de Raízes / Mandioca',
      portion: `${scG(180)}g`,
      baseQty: scG(180),
      unit: 'g',
      householdMeasure: '5 col. sopa cheias ou 3 pedaços',
      calories: sc(165),
      protein: 4,
      carbs: sc(35),
      fat: 1,
      fiber: 3,
    },
    {
      id: 'dn_c_base',
      mealSection: 'dinner',
      block: 'Bloco C',
      name: '[C-Base] Salada + Legumes Refogados + Azeite',
      portion: '120g legumes + 13 ml azeite',
      baseQty: 1,
      unit: 'prato',
      householdMeasure: 'Folhas livres + 5 col. legumes + 1 col. sopa azeite',
      calories: 161,
      protein: 2,
      carbs: 9,
      fat: 13,
      fiber: 4.5,
    },
    {
      id: 'dn_c_extra1',
      mealSection: 'dinner',
      block: 'Bloco C',
      name: '[C-Extra 1] Mix de Oleaginosas s/ Sal',
      portion: '15g',
      baseQty: 15,
      unit: 'g',
      householdMeasure: '3 castanhas-do-pará ou 12 amêndoas',
      calories: 92,
      protein: 2,
      carbs: 2,
      fat: 8,
      fiber: 1.2,
    },
    {
      id: 'dn_c_extra2',
      mealSection: 'dinner',
      block: 'Bloco C',
      name: '[C-Extra 2] Abacate Natural',
      portion: '45g',
      baseQty: 45,
      unit: 'g',
      householdMeasure: '2 col. sopa cheias',
      calories: 84,
      protein: 1,
      carbs: 2,
      fat: 8,
      fiber: 3,
    },

    // Fim de Semana
    {
      id: 'wk_meal1',
      mealSection: 'weekend',
      block: 'Refeição Livre',
      name: 'Hambúrguer Caseiro Completo (Patinho + Queijo + Pão)',
      portion: '170g carne + 40g queijo + 1 pão',
      baseQty: 1,
      unit: 'unid',
      householdMeasure: '1 hambúrguer grande montado',
      calories: 685,
      protein: 58,
      carbs: 45,
      fat: 30,
    },
    {
      id: 'wk_meal2',
      mealSection: 'weekend',
      block: 'Refeição Livre',
      name: 'Macarrão de Domingo ao Sugo c/ Patinho Moído',
      portion: '200g massa + 160g carne + parmesão',
      baseQty: 1,
      unit: 'prato',
      householdMeasure: '1 prato raso bem servido + 6 col. carne',
      calories: 695,
      protein: 59,
      carbs: 62,
      fat: 21,
    },
  ];

  // 10. Golden Rules & Clinical Summary
  const goldenRules: string[] = [
    data.consumesAlcohol
      ? 'Regra do Fim de Semana Estratégico: Use os presets "Sexta Social" e "Domingo Social" nos dias de bebida — nunca corte as proteínas, reduza apenas carboidratos e gorduras extras.'
      : 'Consistência sobre Perfeição: O déficit semanal acumulado dita o resultado; se sair da linha em uma refeição, retome normalmente na seguinte.',
    data.stressLevel !== 'low'
      ? 'Blindagem contra Estresse: Mantenha a garrafa de água sempre à vista e respeite o lanche da tarde programado para evitar que ansiedade se disfarce de fome.'
      : 'Ritmo Constante: Mantenha horários aproximados para as 4 refeições e priorize proteínas em todas elas.',
    hasCholesterol || hasHypertension
      ? `Suporte Cardiovascular Ativo: Priorize fibras solúveis (≥${fiberTargetG}g/dia: aveia, feijão, legumes), azeite cru e temperos naturais mantendo sódio ≤ ${sodiumTargetMg} mg.`
      : 'Qualidade dos Alimentos: Comida brasileira de verdade (arroz, feijão, carnes magras, frutas e salada) garante saciedade e micronutrientes.',
    'Montagem por Blocos Sem Estresse: Não precisa seguir cardápio engessado — escolha 1 item de cada bloco conforme o que estiver pronto em casa.',
    `Hidratação Meta (${(waterTargetMl / 1000).toFixed(1)}L/dia): Uma boa hidratação reduz confusão entre sede e fome e melhora performance nos treinos.`,
  ];

  const snackSwaps = [
    {
      title: 'Substituto do Bolo Doce',
      description: '1 fatia pão integral tostado + 1 col. sopa pasta de amendoim integral + banana fatiada',
      macros: '~210 kcal | 7g P',
    },
    {
      title: 'Opção Salgada Prática',
      description: '2 ovos cozidos com orégano e fio de azeite + café preto',
      macros: '~180 kcal | 12g P',
    },
    {
      title: 'Cremoso Doce Sacietógeno',
      description: 'Iogurte natural desnatado + 1 col. sopa cacau 100% + banana picada',
      macros: '~210 kcal | 10g P',
    },
    {
      title: 'Crocante Salgado',
      description: '30g mix de sementes de girassol e abóbora + 1 maçã',
      macros: '~220 kcal | 7g P',
    },
  ];

  const clinicalSummary =
    data.clinicalConditions.length > 0
      ? `Plano calibrado para ${data.clinicalConditions.join(', ')}: foco em gorduras insaturadas (azeite, abacate, oleaginosas), fibras solúveis (≥${fiberTargetG}g/dia) e controle de sódio (≤${sodiumTargetMg}mg/dia).`
      : 'Plano equilibrado com comida brasileira do dia a dia, priorizando saciedade, preservação de massa magra e aderência a longo prazo.';

  return {
    generatedAt: new Date().toISOString(),
    generatedBy: 'offline-engine',
    tmb,
    activityFactor,
    activityLabel,
    get,
    dailyKcal,
    proteinG,
    carbsG,
    fatG,
    waterTargetMl,
    fiberTargetG,
    sodiumTargetMg,
    cholesterolTargetMg,
    estimatedMonthsToGoal,
    goalPresets,
    mealSections,
    blocks,
    goldenRules,
    snackSwaps,
    clinicalSummary,
  };
}

export async function enhancePlanWithGemini(
  data: AnamneseData,
  basePlan: GeneratedPlan,
  apiKey: string
): Promise<GeneratedPlan> {
  const prompt = `Você é um nutricionista esportivo brasileiro especialista em dieta flexível com comida brasileira real (TACO/TBCA).
Com base nesta anamnese, refine as 5 Regras de Ouro, o Resumo Clínico e 4 Trocas Inteligentes de Lanches para o perfil abaixo.
NÃO adicione suplementos que o usuário não usa. Respeite aversões (${data.hatedFoods || 'nenhuma'}) e alergias (${data.allergies.join(', ') || 'nenhuma'}).

Perfil:
- ${data.age} anos, ${data.sex === 'male' ? 'Masculino' : 'Feminino'}, ${data.heightCm} cm, ${data.currentWeightKg} kg → Meta: ${data.goalWeightKg} kg
- Metas calculadas: ${basePlan.dailyKcal} kcal | ${basePlan.proteinG}g P | ${basePlan.carbsG}g C | ${basePlan.fatG}g G
- Condições clínicas: ${data.clinicalConditions.join(', ') || 'Nenhuma'} ${data.clinicalNotes}
- Rotina: trabalho ${data.workActivity}, ${data.strengthSessionsPerWeek}x musculação, ${data.cardioSessionsPerWeek}x cardio, estresse ${data.stressLevel}
- Álcool: ${data.consumesAlcohol ? data.alcoholDetails : 'Não consome'}
- Favoritos: ${data.favoriteFoods}
- Lanches atuais: ${data.currentSnacks} (gatilho: ${data.snackingTrigger})
- Suplementos ativos: ${data.supplements.join(', ') || 'Nenhum'}

Responda APENAS em JSON válido no schema solicitado.`;

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      clinicalSummary: { type: 'STRING' },
      goldenRules: { type: 'ARRAY', items: { type: 'STRING' } },
      snackSwaps: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            title: { type: 'STRING' },
            description: { type: 'STRING' },
            macros: { type: 'STRING' },
          },
          required: ['title', 'description', 'macros'],
        },
      },
    },
    required: ['clinicalSummary', 'goldenRules', 'snackSwaps'],
  };

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey.trim()}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Gemini API HTTP ${res.status}: ${text.slice(0, 120)}`);
  }

  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('Resposta vazia da API Gemini.');

  const parsed = JSON.parse(raw);
  return {
    ...basePlan,
    generatedAt: new Date().toISOString(),
    generatedBy: 'gemini-ai',
    clinicalSummary: parsed.clinicalSummary || basePlan.clinicalSummary,
    goldenRules: Array.isArray(parsed.goldenRules) && parsed.goldenRules.length ? parsed.goldenRules : basePlan.goldenRules,
    snackSwaps: Array.isArray(parsed.snackSwaps) && parsed.snackSwaps.length ? parsed.snackSwaps : basePlan.snackSwaps,
  };
}
