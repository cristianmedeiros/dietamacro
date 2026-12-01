import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Globe,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  FoodCategory,
  FoodItem,
  LoggedFoodItem,
  MealBlockOption,
  MealSectionId,
} from '../types/dietamacro';
import { BRAZILIAN_FOODS } from '../data/brazilianFoods';
import { loadTbcaFoods } from '../lib/tbcaLoader';
import { trackEvent } from '../lib/analytics';
import { ModalDialog } from './ModalDialog';
import { BlockEditorModal } from './BlockEditorModal';

interface AddFoodModalProps {
  open: boolean;
  mealId: MealSectionId;
  mealLabel: string;
  mealBlocks: MealBlockOption[];
  customFoods: FoodItem[];
  recentFoods: LoggedFoodItem[];
  onClose: () => void;
  onAddLoggedItem: (mealId: MealSectionId, item: LoggedFoodItem) => void;
  onSaveCustomFood: (food: FoodItem) => void;
  onSaveBlock: (block: MealBlockOption) => void;
  onDeleteBlock: (blockId: string) => void;
}

const CATEGORIES: ('Todos' | FoodCategory)[] = [
  'Todos',
  'Proteína',
  'Carboidrato',
  'Leguminosa',
  'Fruta',
  'Laticínio',
  'Gordura Boa',
  'Verdura/Legume',
  'Fim de Semana',
];

interface OffProduct {
  code: string;
  product_name?: string;
  brands?: string;
  nutriments?: {
    'energy-kcal_100g'?: number;
    proteins_100g?: number;
    carbohydrates_100g?: number;
    fat_100g?: number;
    fiber_100g?: number;
    sodium_100g?: number;
  };
}

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export const AddFoodModal: React.FC<AddFoodModalProps> = ({
  open,
  mealId,
  mealLabel,
  mealBlocks,
  customFoods,
  recentFoods,
  onClose,
  onAddLoggedItem,
  onSaveCustomFood,
  onSaveBlock,
  onDeleteBlock,
}) => {
  const [tab, setTab] = useState<'blocks' | 'recent' | 'taco' | 'off' | 'custom'>('blocks');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Todos' | FoodCategory>('Todos');
  const [selectedPortions, setSelectedPortions] = useState<Record<string, string>>({});
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);

  // Lazy-loaded TBCA dataset
  const [tbcaFoods, setTbcaFoods] = useState<FoodItem[]>([]);
  const [tbcaLoading, setTbcaLoading] = useState(true);

  // Block Editor Modal state
  const [blockEditor, setBlockEditor] = useState<{
    mode: 'create' | 'edit' | 'duplicate';
    block?: MealBlockOption | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    loadTbcaFoods()
      .then((items) => {
        if (active) setTbcaFoods(items);
      })
      .finally(() => {
        if (active) setTbcaLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // OpenFoodFacts BR search state
  const [offQuery, setOffQuery] = useState('');
  const [offLoading, setOffLoading] = useState(false);
  const [offResults, setOffResults] = useState<FoodItem[]>([]);
  const [offError, setOffError] = useState<string | null>(null);

  // Custom Food Form state
  const [customForm, setCustomForm] = useState({
    name: '',
    qty: '100',
    unit: 'g',
    householdMeasure: '',
    p: '',
    c: '',
    f: '',
    fiber: '',
    sodium: '',
    overrideKcal: false,
    manualKcal: '',
    saveToLibrary: true,
  });

  const allLocalFoods = useMemo(
    () => [...customFoods, ...BRAZILIAN_FOODS, ...tbcaFoods],
    [customFoods, tbcaFoods]
  );

  const filteredFoods = useMemo(() => {
    const q = normalizeText(searchQuery.trim());
    const matches = allLocalFoods.filter((item) => {
      const matchesCat = categoryFilter === 'Todos' || item.category === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        normalizeText(item.name).includes(q) ||
        normalizeText(item.householdMeasure || '').includes(q)
      );
    });
    return {
      total: matches.length,
      items: matches.slice(0, 50),
    };
  }, [allLocalFoods, searchQuery, categoryFilter]);

  const sectionBlocks = useMemo(
    () => mealBlocks.filter((b) => b.mealSection === mealId || b.mealSection === 'weekend'),
    [mealBlocks, mealId]
  );

  const groupedBlocks = useMemo(() => {
    const map = new Map<string, MealBlockOption[]>();
    sectionBlocks.forEach((b) => {
      const key = b.mealSection === 'weekend' ? 'Fim de Semana' : b.block;
      const list = map.get(key) || [];
      list.push(b);
      map.set(key, list);
    });
    return Array.from(map.entries());
  }, [sectionBlocks]);

  const flashAdded = (id: string) => {
    setAddedFeedbackId(id);
    setTimeout(() => {
      setAddedFeedbackId((curr) => (curr === id ? null : curr));
    }, 900);
  };

  const handleAddFoodItem = (food: FoodItem) => {
    const rawQty = selectedPortions[food.id];
    const qty =
      rawQty !== undefined ? Math.max(0.1, parseFloat(rawQty) || food.baseQty) : food.baseQty;

    const logged: LoggedFoodItem = {
      id: `${crypto.randomUUID()}`,
      name: food.name,
      baseQty: food.baseQty,
      unit: food.unit,
      step: food.step,
      householdMeasure: food.householdMeasure,
      baseKcal: food.kcal,
      baseP: food.p,
      baseC: food.c,
      baseF: food.f,
      baseFiber: food.fiber,
      baseSodium: food.sodium,
      currentQty: qty,
    };

    onAddLoggedItem(mealId, logged);
    trackEvent('food_logged', {
      meal: mealId,
      source: food.source === 'OpenFoodFacts' ? 'openfoodfacts' : food.source === 'Custom' ? 'custom' : 'tbca',
      item_count: 1,
    });
    flashAdded(food.id);
  };

  const handleAddRecentItem = (item: LoggedFoodItem) => {
    const rawQty = selectedPortions[`rec-${item.id}`];
    const qty =
      rawQty !== undefined ? Math.max(0.1, parseFloat(rawQty) || item.currentQty) : item.currentQty;

    const logged: LoggedFoodItem = {
      ...item,
      id: `rec-${crypto.randomUUID()}`,
      currentQty: qty,
    };
    onAddLoggedItem(mealId, logged);
    trackEvent('food_logged', { meal: mealId, source: 'recentes', item_count: 1 });
    flashAdded(`rec-${item.id}`);
  };

  const handleAddBlockOption = (opt: MealBlockOption) => {
    const logged: LoggedFoodItem = {
      id: `blk-${crypto.randomUUID()}`,
      name: opt.name,
      baseQty: opt.baseQty,
      unit: opt.unit,
      step: opt.unit === 'g' ? 25 : 0.5,
      householdMeasure: opt.householdMeasure,
      baseKcal: opt.calories,
      baseP: opt.protein,
      baseC: opt.carbs,
      baseF: opt.fat,
      baseFiber: opt.fiber,
      baseSodium: opt.sodium,
      currentQty: opt.baseQty,
      blockTag: opt.block,
    };
    onAddLoggedItem(mealId, logged);
    trackEvent('food_logged', { meal: mealId, source: 'refeicoes', item_count: 1 });
    flashAdded(opt.id);
  };

  const handleSearchOpenFoodFacts = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = offQuery.trim();
    if (!q) return;

    setOffLoading(true);
    setOffError(null);
    try {
      const isBarcode = /^\d{8,14}$/.test(q);
      let products: OffProduct[] = [];

      if (isBarcode) {
        const res = await fetch(`https://br.openfoodfacts.org/api/v2/product/${q}.json`);
        const data = await res.json();
        if (data?.status === 1 && data.product) {
          products = [data.product];
        }
      } else {
        const url = `https://br.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
          q
        )}&search_simple=1&action=process&json=1&page_size=15&fields=code,product_name,brands,nutriments`;
        const res = await fetch(url);
        const data = await res.json();
        products = Array.isArray(data?.products) ? data.products : [];
      }

      const mapped: FoodItem[] = products
        .filter((p) => p.product_name && p.nutriments)
        .map((p) => {
          const n = p.nutriments || {};
          const pVal = Math.round((Number(n.proteins_100g) || 0) * 10) / 10;
          const cVal = Math.round((Number(n.carbohydrates_100g) || 0) * 10) / 10;
          const fVal = Math.round((Number(n.fat_100g) || 0) * 10) / 10;
          const kcal =
            Number(n['energy-kcal_100g']) > 0
              ? Math.round(Number(n['energy-kcal_100g']))
              : Math.round(pVal * 4 + cVal * 4 + fVal * 9);
          const fiber = Math.round((Number(n.fiber_100g) || 0) * 10) / 10;
          const sodiumMg = Math.round((Number(n.sodium_100g) || 0) * 1000);

          return {
            id: `off-${p.code}`,
            name: p.brands ? `${p.product_name} (${p.brands})` : p.product_name || 'Produto',
            category: 'Personalizado',
            baseQty: 100,
            unit: 'g',
            step: 25,
            householdMeasure: 'Rótulo / 100g (OpenFoodFacts BR)',
            kcal,
            p: pVal,
            c: cVal,
            f: fVal,
            fiber,
            sodium: sodiumMg,
            source: 'OpenFoodFacts',
          };
        });

      setOffResults(mapped);
      if (mapped.length === 0) {
        setOffError(
          'Nenhum produto encontrado no OpenFoodFacts Brasil. Tente outro termo ou código de barras.'
        );
      }
    } catch {
      setOffError(
        'Não foi possível consultar o OpenFoodFacts Brasil agora. Verifique sua conexão.'
      );
    } finally {
      setOffLoading(false);
    }
  };

  const autoCustomKcal = useMemo(() => {
    const p = parseFloat(customForm.p) || 0;
    const c = parseFloat(customForm.c) || 0;
    const f = parseFloat(customForm.f) || 0;
    return Math.round(p * 4 + c * 4 + f * 9);
  }, [customForm.p, customForm.c, customForm.f]);

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customForm.name.trim()) return;

    const p = parseFloat(customForm.p) || 0;
    const c = parseFloat(customForm.c) || 0;
    const f = parseFloat(customForm.f) || 0;
    const fiber = parseFloat(customForm.fiber) || 0;
    const sodium = parseFloat(customForm.sodium) || 0;
    const baseQty = Math.max(0.1, parseFloat(customForm.qty) || 100);
    const kcal =
      customForm.overrideKcal && customForm.manualKcal !== ''
        ? Math.max(0, Math.round(parseFloat(customForm.manualKcal) || 0))
        : autoCustomKcal;

    const newFood: FoodItem = {
      id: `custom-${crypto.randomUUID()}`,
      name: customForm.name.trim(),
      category: 'Personalizado',
      baseQty,
      unit: customForm.unit.trim() || 'g',
      step: baseQty >= 50 ? 25 : baseQty >= 10 ? 5 : 0.5,
      householdMeasure: customForm.householdMeasure.trim() || undefined,
      kcal,
      p,
      c,
      f,
      fiber,
      sodium,
      source: 'Custom',
    };

    if (customForm.saveToLibrary) {
      onSaveCustomFood(newFood);
    }
    handleAddFoodItem(newFood);
    setCustomForm({
      name: '',
      qty: '100',
      unit: 'g',
      householdMeasure: '',
      p: '',
      c: '',
      f: '',
      fiber: '',
      sodium: '',
      overrideKcal: false,
      manualKcal: '',
      saveToLibrary: true,
    });
    onClose();
  };

  return (
    <>
      <ModalDialog
        open={open}
        onClose={onClose}
        labelledBy="add-food-modal-title"
        maxWidthClass="max-w-3xl"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Utensils className="w-4 h-4" />
            </div>
            <div>
              <h2 id="add-food-modal-title" className="text-sm font-bold">
                Adicionar em {mealLabel}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Escolha entre suas Refeições salvas, Recentes, Tabela BR (TACO/TBCA) ou OpenFoodFacts Brasil
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          {[
            { id: 'blocks', label: 'Refeições', icon: Layers },
            { id: 'recent', label: `Recentes (${recentFoods.length})`, icon: Clock },
            {
              id: 'taco',
              label: `Tabela BR (${allLocalFoods.length.toLocaleString('pt-BR')})`,
              icon: Utensils,
            },
            { id: 'off', label: 'OpenFoodFacts BR', icon: Globe },
            { id: 'custom', label: 'Personalizado', icon: Plus },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {tab === 'blocks' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Escolha uma refeição salva ou crie, edite e duplique suas próprias refeições com alimentos da Tabela BR.
                </p>
                <button
                  type="button"
                  onClick={() => setBlockEditor({ mode: 'create', block: null })}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nova Refeição</span>
                </button>
              </div>

              {groupedBlocks.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 space-y-2">
                  <p>Nenhuma refeição salva para {mealLabel} ainda.</p>
                  <button
                    type="button"
                    onClick={() => setBlockEditor({ mode: 'create', block: null })}
                    className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    + Criar primeira refeição consultando alimentos
                  </button>
                </div>
              ) : (
                groupedBlocks.map(([blockName, options]) => (
                  <div key={blockName} className="space-y-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      {blockName}
                    </h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      {options.map((opt) => {
                        const isAdded = addedFeedbackId === opt.id;
                        return (
                          <div
                            key={opt.id}
                            className="p-3 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {opt.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {opt.portion} •{' '}
                                <span className="italic">{opt.householdMeasure}</span>
                              </div>
                              <div className="flex items-center gap-2.5 mt-1 text-[11px] tabular-nums">
                                <span className="font-bold text-slate-800 dark:text-slate-200">
                                  {opt.calories} kcal
                                </span>
                                <span className="text-blue-600 dark:text-blue-400 font-semibold">
                                  {opt.protein}g P
                                </span>
                                <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                  {opt.carbs}g C
                                </span>
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  {opt.fat}g G
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                              <button
                                type="button"
                                title="Editar refeição"
                                aria-label={`Editar ${opt.name}`}
                                onClick={() => setBlockEditor({ mode: 'edit', block: opt })}
                                className="p-2 rounded-lg text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Duplicar refeição"
                                aria-label={`Duplicar ${opt.name}`}
                                onClick={() => setBlockEditor({ mode: 'duplicate', block: opt })}
                                className="p-2 rounded-lg text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Excluir refeição"
                                aria-label={`Excluir ${opt.name}`}
                                onClick={() => onDeleteBlock(opt.id)}
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAddBlockOption(opt)}
                                className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                  isAdded
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-600 dark:hover:bg-emerald-500 text-white'
                                }`}
                              >
                                {isAdded ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>{isAdded ? 'Ok!' : 'Adicionar'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'recent' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Alimentos registrados recentemente no seu diário — adicione novamente em {mealLabel} com 1 clique.
              </p>

              {recentFoods.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-400">
                  Nenhum alimento registrado recentemente ainda. Assim que você adicionar itens no diário, eles aparecerão aqui.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-96 overflow-y-auto">
                  {recentFoods.map((item) => {
                    const key = `rec-${item.id}`;
                    const qtyStr =
                      selectedPortions[key] !== undefined
                        ? selectedPortions[key]
                        : String(item.currentQty);
                    const ratio = (parseFloat(qtyStr) || 0) / (item.baseQty || 1);
                    const kcal = Math.round(item.baseKcal * ratio);
                    const p = Math.round(item.baseP * ratio * 10) / 10;
                    const c = Math.round(item.baseC * ratio * 10) / 10;
                    const f = Math.round(item.baseF * ratio * 10) / 10;
                    const isAdded = addedFeedbackId === key;

                    return (
                      <div
                        key={item.id}
                        className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.name}</div>
                          {item.householdMeasure && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {item.householdMeasure}
                            </div>
                          )}
                          <div className="flex items-center gap-2.5 mt-1 text-[11px] tabular-nums">
                            <span className="font-bold">{kcal} kcal</span>
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              {p}g P
                            </span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              {c}g C
                            </span>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              {f}g G
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-2 py-1 border border-slate-200 dark:border-slate-700">
                            <input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              aria-label={`Quantidade de ${item.name}`}
                              value={qtyStr}
                              onChange={(e) =>
                                setSelectedPortions((prev) => ({
                                  ...prev,
                                  [key]: e.target.value,
                                }))
                              }
                              className="w-16 text-right bg-transparent text-xs font-bold tabular-nums focus:outline-none pr-1"
                            />
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {item.unit}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddRecentItem(item)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              isAdded
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-600 text-white'
                            }`}
                          >
                            {isAdded ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            <span>{isAdded ? 'Ok' : 'Add'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'taco' && (
            <div className="space-y-3">
              <search className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    autoFocus
                    placeholder="Buscar frango, arroz, feijao, queijo minas, acai, mandioca..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          categoryFilter === cat
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                  {tbcaLoading && (
                    <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 shrink-0">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      TBCA...
                    </span>
                  )}
                </div>
              </search>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-80 overflow-y-auto">
                {filteredFoods.items.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Nenhum alimento encontrado. Use a aba OpenFoodFacts BR ou Personalizado!
                  </div>
                ) : (
                  <>
                    {filteredFoods.items.map((food) => {
                      const qtyStr =
                        selectedPortions[food.id] !== undefined
                          ? selectedPortions[food.id]
                          : String(food.baseQty);
                      const ratio = (parseFloat(qtyStr) || 0) / food.baseQty;
                      const kcal = Math.round(food.kcal * ratio);
                      const p = Math.round(food.p * ratio * 10) / 10;
                      const c = Math.round(food.c * ratio * 10) / 10;
                      const f = Math.round(food.f * ratio * 10) / 10;
                      const isAdded = addedFeedbackId === food.id;

                      return (
                        <div
                          key={food.id}
                          className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold">{food.name}</span>
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                {food.category}
                              </span>
                            </div>
                            {food.householdMeasure && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                Ref. ({food.baseQty}
                                {food.unit}): {food.householdMeasure}
                              </div>
                            )}
                            <div className="flex items-center gap-2.5 mt-1 text-[11px] tabular-nums">
                              <span className="font-bold">{kcal} kcal</span>
                              <span className="text-blue-600 dark:text-blue-400 font-semibold">
                                {p}g P
                              </span>
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                {c}g C
                              </span>
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                {f}g G
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-center">
                            <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-2 py-1 border border-slate-200 dark:border-slate-700">
                              <input
                                type="number"
                                inputMode="decimal"
                                min="0"
                                step="any"
                                aria-label={`Quantidade de ${food.name}`}
                                value={qtyStr}
                                onChange={(e) =>
                                  setSelectedPortions((prev) => ({
                                    ...prev,
                                    [food.id]: e.target.value,
                                  }))
                                }
                                className="w-16 text-right bg-transparent text-xs font-bold tabular-nums focus:outline-none pr-1"
                              />
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {food.unit}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddFoodItem(food)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                                isAdded
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 dark:bg-emerald-600 hover:bg-emerald-600 text-white'
                              }`}
                            >
                              {isAdded ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>{isAdded ? 'Ok' : 'Add'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredFoods.total > 50 && (
                      <div className="p-2.5 text-center text-[11px] text-slate-400">
                        Mostrando 50 de {filteredFoods.total.toLocaleString('pt-BR')} alimentos.
                        Digite para refinar a busca.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'off' && (
            <div className="space-y-4">
              <form onSubmit={handleSearchOpenFoodFacts} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    placeholder="Digite o nome do produto BR (ex.: Iogurte Itambé) ou código de barras EAN..."
                    value={offQuery}
                    onChange={(e) => setOffQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={offLoading}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {offLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Buscar</span>
                </button>
              </form>

              {offError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {offError}
                </div>
              )}

              {offResults.length > 0 && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-72 overflow-y-auto">
                  {offResults.map((food) => {
                    const isAdded = addedFeedbackId === food.id;
                    return (
                      <div
                        key={food.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{food.name}</div>
                          <div className="flex items-center gap-2.5 mt-1 text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {food.kcal} kcal / 100g
                            </span>
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              {food.p}g P
                            </span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              {food.c}g C
                            </span>
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              {food.f}g G
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddFoodItem(food)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          {isAdded ? 'Adicionado!' : '+ 100g'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'custom' && (
            <form onSubmit={handleSubmitCustom} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="cf-name" className="block text-xs font-semibold mb-1">
                    Nome do Alimento / Prato *
                  </label>
                  <input
                    id="cf-name"
                    type="text"
                    required
                    placeholder="Ex.: Pão de Queijo Caseiro"
                    value={customForm.name}
                    onChange={(e) => setCustomForm({ ...customForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="cf-qty" className="block text-xs font-semibold mb-1">
                      Porção
                    </label>
                    <input
                      id="cf-qty"
                      type="number"
                      inputMode="decimal"
                      min="0.1"
                      step="any"
                      required
                      value={customForm.qty}
                      onChange={(e) => setCustomForm({ ...customForm, qty: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm font-bold tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                  <div>
                    <label htmlFor="cf-unit" className="block text-xs font-semibold mb-1">
                      Unidade
                    </label>
                    <input
                      id="cf-unit"
                      type="text"
                      placeholder="g, ml, fatia"
                      value={customForm.unit}
                      onChange={(e) => setCustomForm({ ...customForm, unit: e.target.value })}
                      className="w-full px-2.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                  <label
                    htmlFor="cf-p"
                    className="block text-[11px] font-bold uppercase text-blue-700 dark:text-blue-400"
                  >
                    Proteína (g)
                  </label>
                  <input
                    id="cf-p"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={customForm.p}
                    onChange={(e) => setCustomForm({ ...customForm, p: e.target.value })}
                    className="mt-1 w-full bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-bold tabular-nums border border-blue-200 dark:border-blue-800 rounded-lg"
                  />
                </div>
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                  <label
                    htmlFor="cf-c"
                    className="block text-[11px] font-bold uppercase text-amber-800 dark:text-amber-400"
                  >
                    Carboidrato (g)
                  </label>
                  <input
                    id="cf-c"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={customForm.c}
                    onChange={(e) => setCustomForm({ ...customForm, c: e.target.value })}
                    className="mt-1 w-full bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-bold tabular-nums border border-amber-200 dark:border-amber-800 rounded-lg"
                  />
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                  <label
                    htmlFor="cf-f"
                    className="block text-[11px] font-bold uppercase text-rose-700 dark:text-rose-400"
                  >
                    Gordura (g)
                  </label>
                  <input
                    id="cf-f"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={customForm.f}
                    onChange={(e) => setCustomForm({ ...customForm, f: e.target.value })}
                    className="mt-1 w-full bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-bold tabular-nums border border-rose-200 dark:border-rose-800 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold">
                    Energia calculada:{' '}
                    <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {autoCustomKcal} kcal
                    </span>{' '}
                    <span className="text-[11px] font-normal text-slate-500">(4P + 4C + 9G)</span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={customForm.overrideKcal}
                      onChange={(e) =>
                        setCustomForm({ ...customForm, overrideKcal: e.target.checked })
                      }
                      className="rounded accent-emerald-600"
                    />
                    <span>Sobrescrever calorias manualmente (ex.: bebidas alcoólicas)</span>
                  </label>
                </div>
                {customForm.overrideKcal && (
                  <input
                    type="number"
                    inputMode="numeric"
                    min="0"
                    placeholder={String(autoCustomKcal)}
                    value={customForm.manualKcal}
                    onChange={(e) => setCustomForm({ ...customForm, manualKcal: e.target.value })}
                    className="w-28 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-bold tabular-nums border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customForm.saveToLibrary}
                  onChange={(e) =>
                    setCustomForm({ ...customForm, saveToLibrary: e.target.checked })
                  }
                  className="rounded accent-emerald-600"
                />
                <span>Salvar na minha biblioteca local para reutilizar depois</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Adicionar Alimento</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        {tab !== 'custom' && (
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-900/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Dica: você pode adicionar vários itens antes de fechar.
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Concluir
            </button>
          </div>
        )}
      </ModalDialog>

      {blockEditor && (
        <BlockEditorModal
          open={true}
          mode={blockEditor.mode}
          initialBlock={blockEditor.block}
          defaultMealSection={mealId}
          availableFoods={allLocalFoods}
          onClose={() => setBlockEditor(null)}
          onSave={onSaveBlock}
        />
      )}
    </>
  );
};
