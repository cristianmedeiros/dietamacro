import React, { useMemo, useState } from 'react';
import { Check, Layers, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  BlockIngredient,
  FoodItem,
  MealBlockOption,
  MealSectionId,
} from '../types/dietamacro';
import { ModalDialog } from './ModalDialog';

interface BlockEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit' | 'duplicate';
  initialBlock?: MealBlockOption | null;
  defaultMealSection: MealSectionId | 'weekend';
  availableFoods: FoodItem[];
  onClose: () => void;
  onSave: (block: MealBlockOption) => void;
}

const MEAL_OPTIONS: { value: MealSectionId | 'weekend'; label: string }[] = [
  { value: 'breakfast', label: 'Café da Manhã' },
  { value: 'lunch', label: 'Almoço' },
  { value: 'snack', label: 'Lanche da Tarde' },
  { value: 'dinner', label: 'Jantar' },
  { value: 'weekend', label: 'Fim de Semana' },
];

const BLOCK_GROUP_SUGGESTIONS = [
  'Base Fixa',
  'Bloco A',
  'Bloco B',
  'Bloco C',
  'Bloco D',
  'Refeição Livre',
];

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export const BlockEditorModal: React.FC<BlockEditorModalProps> = ({
  open,
  mode,
  initialBlock,
  defaultMealSection,
  availableFoods,
  onClose,
  onSave,
}) => {
  const isDuplicate = mode === 'duplicate';
  const isEdit = mode === 'edit';

  const [name, setName] = useState(() => {
    if (!initialBlock) return '';
    return isDuplicate ? `${initialBlock.name} (Cópia)` : initialBlock.name;
  });
  const [mealSection, setMealSection] = useState<MealSectionId | 'weekend'>(
    initialBlock?.mealSection || defaultMealSection
  );
  const [blockGroup, setBlockGroup] = useState(initialBlock?.block || 'Bloco A');
  const [householdMeasure, setHouseholdMeasure] = useState(
    initialBlock?.householdMeasure || ''
  );
  const [portionText, setPortionText] = useState(initialBlock?.portion || '1 porção');

  const [ingredients, setIngredients] = useState<BlockIngredient[]>(() => {
    if (!initialBlock?.ingredients?.length) return [];
    return initialBlock.ingredients.map((ing) => ({
      ...ing,
      id: isDuplicate ? crypto.randomUUID() : ing.id,
    }));
  });

  // Fallback manual macros when editing/creating a block without itemized ingredients
  const [manualP, setManualP] = useState(String(initialBlock?.protein ?? 0));
  const [manualC, setManualC] = useState(String(initialBlock?.carbs ?? 0));
  const [manualF, setManualF] = useState(String(initialBlock?.fat ?? 0));
  const [manualKcal, setManualKcal] = useState(String(initialBlock?.calories ?? 0));

  // Food search inside block editor
  const [foodQuery, setFoodQuery] = useState('');

  const filteredFoods = useMemo(() => {
    const q = normalizeText(foodQuery.trim());
    if (!q) return availableFoods.slice(0, 12);
    return availableFoods
      .filter(
        (f) =>
          normalizeText(f.name).includes(q) ||
          normalizeText(f.householdMeasure || '').includes(q)
      )
      .slice(0, 25);
  }, [availableFoods, foodQuery]);

  const ingredientTotals = useMemo(() => {
    return ingredients.reduce(
      (acc, ing) => {
        const ratio = (ing.currentQty || 0) / (ing.baseQty || 1);
        return {
          kcal: acc.kcal + Math.round(ing.baseKcal * ratio),
          p: Math.round((acc.p + ing.baseP * ratio) * 10) / 10,
          c: Math.round((acc.c + ing.baseC * ratio) * 10) / 10,
          f: Math.round((acc.f + ing.baseF * ratio) * 10) / 10,
          fiber: Math.round((acc.fiber + (ing.baseFiber || 0) * ratio) * 10) / 10,
          sodium: Math.round(acc.sodium + (ing.baseSodium || 0) * ratio),
        };
      },
      { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sodium: 0 }
    );
  }, [ingredients]);

  const usingIngredients = ingredients.length > 0;

  const displayTotals = usingIngredients
    ? ingredientTotals
    : {
        kcal: Math.round(parseFloat(manualKcal) || 0),
        p: Math.round((parseFloat(manualP) || 0) * 10) / 10,
        c: Math.round((parseFloat(manualC) || 0) * 10) / 10,
        f: Math.round((parseFloat(manualF) || 0) * 10) / 10,
        fiber: initialBlock?.fiber || 0,
        sodium: initialBlock?.sodium || 0,
      };

  const handleAddIngredient = (food: FoodItem) => {
    const newIng: BlockIngredient = {
      id: crypto.randomUUID(),
      name: food.name,
      baseQty: food.baseQty,
      unit: food.unit,
      currentQty: food.baseQty,
      baseKcal: food.kcal,
      baseP: food.p,
      baseC: food.c,
      baseF: food.f,
      baseFiber: food.fiber,
      baseSodium: food.sodium,
    };
    setIngredients((prev) => [...prev, newIng]);
    if (!name.trim()) {
      setName(food.name);
    }
  };

  const handleUpdateIngredientQty = (id: string, qty: number) => {
    setIngredients((prev) =>
      prev.map((ing) => (ing.id === id ? { ...ing, currentQty: Math.max(0, qty) } : ing))
    );
  };

  const handleRemoveIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((ing) => ing.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const autoPortion = usingIngredients
      ? ingredients.map((i) => `${i.currentQty}${i.unit} ${i.name.split(' ')[0]}`).join(' + ')
      : portionText.trim() || '1 porção';

    const blockToSave: MealBlockOption = {
      id: isEdit && initialBlock ? initialBlock.id : `blk-${crypto.randomUUID()}`,
      mealSection,
      block: blockGroup.trim() || 'Bloco A',
      name: name.trim(),
      portion: autoPortion.slice(0, 120),
      baseQty: 1,
      unit: 'porção',
      householdMeasure: householdMeasure.trim() || autoPortion.slice(0, 100),
      calories: displayTotals.kcal,
      protein: displayTotals.p,
      carbs: displayTotals.c,
      fat: displayTotals.f,
      fiber: displayTotals.fiber,
      sodium: displayTotals.sodium,
      ingredients: usingIngredients ? ingredients : undefined,
    };

    onSave(blockToSave);
    onClose();
  };

  const title =
    mode === 'edit'
      ? 'Editar Refeição'
      : mode === 'duplicate'
      ? 'Duplicar Refeição'
      : 'Nova Refeição';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy="block-editor-title"
      maxWidthClass="max-w-3xl"
    >
      {/* Header */}
      <div className="px-5 py-4 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h2 id="block-editor-title" className="text-sm font-bold">
              {title}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Consulte alimentos da Tabela BR para montar ou ajustar as quantidades desta refeição
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar editor de refeição"
          className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Form Body */}
      <form onSubmit={handleSubmit} className="p-5 overflow-y-auto flex-1 space-y-5">
        {/* Metadata fields */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <label htmlFor="blk-name" className="block text-xs font-semibold mb-1">
              Nome da Refeição *
            </label>
            <input
              id="blk-name"
              type="text"
              required
              placeholder="Ex.: Frango Grelhado + Arroz e Feijão"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="blk-meal" className="block text-xs font-semibold mb-1">
              Momento
            </label>
            <select
              id="blk-meal"
              value={mealSection}
              onChange={(e) => setMealSection(e.target.value as MealSectionId | 'weekend')}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold"
            >
              {MEAL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="blk-group" className="block text-xs font-semibold mb-1">
              Categoria
            </label>
            <input
              id="blk-group"
              type="text"
              list="block-group-list"
              value={blockGroup}
              onChange={(e) => setBlockGroup(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold"
            />
            <datalist id="block-group-list">
              {BLOCK_GROUP_SUGGESTIONS.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-12">
            <label htmlFor="blk-measure" className="block text-xs font-semibold mb-1">
              Medida Caseira (opcional)
            </label>
            <input
              id="blk-measure"
              type="text"
              placeholder="Ex.: 1,5 palma de carne + 5 col. sopa de arroz"
              value={householdMeasure}
              onChange={(e) => setHouseholdMeasure(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
            />
          </div>
        </div>

        {/* Ingredients Composed from Foods */}
        <div className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Alimentos nesta Refeição ({ingredients.length})
            </h3>
            <div className="flex items-center gap-2.5 text-xs tabular-nums">
              <span className="font-extrabold">{displayTotals.kcal} kcal</span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                {displayTotals.p}g P
              </span>
              <span className="font-bold text-amber-600 dark:text-amber-400">
                {displayTotals.c}g C
              </span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                {displayTotals.f}g G
              </span>
            </div>
          </div>

          {ingredients.length > 0 && (
            <div className="space-y-2">
              {ingredients.map((ing) => {
                const ratio = (ing.currentQty || 0) / (ing.baseQty || 1);
                const kcal = Math.round(ing.baseKcal * ratio);
                const p = Math.round(ing.baseP * ratio * 10) / 10;
                const c = Math.round(ing.baseC * ratio * 10) / 10;
                const f = Math.round(ing.baseF * ratio * 10) / 10;

                return (
                  <div
                    key={ing.id}
                    className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{ing.name}</div>
                      <div className="text-[11px] tabular-nums text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {kcal} kcal
                        </span>
                        <span className="text-blue-600 dark:text-blue-400">{p}P</span>
                        <span className="text-amber-600 dark:text-amber-400">{c}C</span>
                        <span className="text-rose-600 dark:text-rose-400">{f}G</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-2 py-1 border border-slate-200 dark:border-slate-700">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`Quantidade de ${ing.name}`}
                          value={ing.currentQty}
                          onChange={(e) =>
                            handleUpdateIngredientQty(ing.id, parseFloat(e.target.value) || 0)
                          }
                          className="w-16 text-right bg-transparent text-xs font-bold tabular-nums focus:outline-none pr-1"
                        />
                        <span className="text-[11px] text-slate-500">{ing.unit}</span>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remover ${ing.name}`}
                        onClick={() => handleRemoveIngredient(ing.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Food Consult / Search Picker */}
          <div className="space-y-2 pt-1">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                placeholder="Consultar alimento para adicionar à refeição (ex.: frango, arroz, feijão, ovo)..."
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
              {filteredFoods.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  Nenhum alimento encontrado para "{foodQuery}".
                </div>
              ) : (
                filteredFoods.map((food) => (
                  <div
                    key={food.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{food.name}</div>
                      <div className="text-[10px] text-slate-500 tabular-nums">
                        {food.baseQty}
                        {food.unit} • {food.kcal} kcal ({food.p}P / {food.c}C / {food.f}G)
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddIngredient(food)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Incluir</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Manual Macro Override (only when no ingredients added) */}
        {!usingIngredients && (
          <div className="space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Ou edite os macros diretamente (sem ingredientes):
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div>
                <label htmlFor="blk-portion" className="block text-[11px] font-semibold mb-1">
                  Porção
                </label>
                <input
                  id="blk-portion"
                  type="text"
                  value={portionText}
                  onChange={(e) => setPortionText(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                />
              </div>
              <div>
                <label htmlFor="blk-kcal" className="block text-[11px] font-semibold mb-1">
                  Kcal
                </label>
                <input
                  id="blk-kcal"
                  type="number"
                  inputMode="numeric"
                  value={manualKcal}
                  onChange={(e) => setManualKcal(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="blk-p" className="block text-[11px] font-semibold mb-1 text-blue-600 dark:text-blue-400">
                  Proteína (g)
                </label>
                <input
                  id="blk-p"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={manualP}
                  onChange={(e) => {
                    setManualP(e.target.value);
                    const p = parseFloat(e.target.value) || 0;
                    const c = parseFloat(manualC) || 0;
                    const f = parseFloat(manualF) || 0;
                    setManualKcal(String(Math.round(p * 4 + c * 4 + f * 9)));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="blk-c" className="block text-[11px] font-semibold mb-1 text-amber-600 dark:text-amber-400">
                  Carbs (g)
                </label>
                <input
                  id="blk-c"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={manualC}
                  onChange={(e) => {
                    setManualC(e.target.value);
                    const p = parseFloat(manualP) || 0;
                    const c = parseFloat(e.target.value) || 0;
                    const f = parseFloat(manualF) || 0;
                    setManualKcal(String(Math.round(p * 4 + c * 4 + f * 9)));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="blk-f" className="block text-[11px] font-semibold mb-1 text-rose-600 dark:text-rose-400">
                  Gordura (g)
                </label>
                <input
                  id="blk-f"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={manualF}
                  onChange={(e) => {
                    setManualF(e.target.value);
                    const p = parseFloat(manualP) || 0;
                    const c = parseFloat(manualC) || 0;
                    const f = parseFloat(e.target.value) || 0;
                    setManualKcal(String(Math.round(p * 4 + c * 4 + f * 9)));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold tabular-nums"
                />
              </div>
            </div>
          </div>
        )}

        {/* Submit Actions */}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Salvar Refeição</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
