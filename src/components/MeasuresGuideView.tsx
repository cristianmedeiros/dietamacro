import React, { useMemo, useState } from 'react';
import { Hand, Scale, Search, Utensils } from 'lucide-react';
import { HAND_MEASURES, HOUSEHOLD_CONVERSIONS } from '../data/measuresGuide';

export const MeasuresGuideView: React.FC = () => {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<string>('Todos');

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HOUSEHOLD_CONVERSIONS.filter((row) => {
      const matchCat = cat === 'Todos' || row.category === cat;
      const matchQ =
        !q ||
        row.food.toLowerCase().includes(q) ||
        row.measure.toLowerCase().includes(q) ||
        row.grams.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [query, cat]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold">Guia Rápido de Medidas Caseiras (Sem Balança)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Todas as conversões abaixo consideram o alimento <strong>já pronto/cozido ou grelhado</strong>, exatamente como vai para o prato. Ideal para almoçar fora ou montar o prato em segundos.
            </p>
          </div>
        </div>
      </div>

      {/* 1. Medidor Portátil (Mão) */}
      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Hand className="w-4 h-4 text-emerald-500" />
          <span>1. Medidor Portátil: Referência pela Sua Mão</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {HAND_MEASURES.map((item) => (
            <div
              key={item.part}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-2xl" aria-hidden="true">
                  {item.emoji}
                </span>
                <div className="text-xs font-bold leading-snug">{item.part}</div>
              </div>
              <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                {item.measures}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.equivalence}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Regra Visual de 3 Segundos */}
      <section className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Utensils className="w-4 h-4 text-emerald-500" />
          <span>2. Regra Visual de 3 Segundos no Prato Raso</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h4 className="text-sm font-bold">No Almoço</h4>
            <div className="h-3 rounded-full overflow-hidden flex">
              <div className="bg-emerald-500 w-1/2" title="50% Salada e Legumes" />
              <div className="bg-blue-500 w-[28%]" title="28% Carne Magra" />
              <div className="bg-amber-500 w-[22%]" title="22% Arroz + Feijão" />
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li>
                <strong className="text-emerald-600 dark:text-emerald-400">50% do prato:</strong> Folhas cruas à vontade + 4 col. sopa de legumes + 1 col. sopa azeite.
              </li>
              <li>
                <strong className="text-blue-600 dark:text-blue-400">25% a 30%:</strong> Carne magra escolhida (1,5 palma da mão).
              </li>
              <li>
                <strong className="text-amber-600 dark:text-amber-400">20% a 25%:</strong> 5 col. sopa de arroz (1 punho) + 1 concha média de feijão.
              </li>
            </ul>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h4 className="text-sm font-bold">No Jantar</h4>
            <div className="h-3 rounded-full overflow-hidden flex">
              <div className="bg-emerald-500 w-1/2" title="50% Salada + Gordura Boa" />
              <div className="bg-blue-500 w-[35%]" title="35% Proteína" />
              <div className="bg-amber-500 w-[15%]" title="15% Carboidrato Moderado" />
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li>
                <strong className="text-emerald-600 dark:text-emerald-400">50% do prato:</strong> Folhas + legumes + 2 col. abacate (ou 3 castanhas).
              </li>
              <li>
                <strong className="text-blue-600 dark:text-blue-400">~35%:</strong> Proteína magra (1,5 palma da mão).
              </li>
              <li>
                <strong className="text-amber-600 dark:text-amber-400">~15% (cantinho):</strong> 3,5 col. arroz + 1/2 concha feijão (retire nos dias sociais com cerveja).
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 3. Tabela de Conversão */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold">3. Tabela de Conversão: Gramas ↔ Medidas Caseiras</h3>
          <div className="flex gap-1.5 flex-wrap">
            {['Todos', 'Proteínas & Queijos', 'Arroz, Feijão & Raízes', 'Pães, Frutas & Gorduras'].map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    cat === c
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {c}
                </button>
              )
            )}
          </div>
        </div>

        <search>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Filtrar alimento ou medida (ex.: arroz, queijo, concha, palma)..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        </search>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-bold">Alimento</th>
                <th className="py-2.5 px-3 font-bold whitespace-nowrap">Peso Pronto</th>
                <th className="py-2.5 pl-3 font-bold">Medida Caseira Exata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredRows.map((row) => (
                <tr key={row.food} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-semibold">{row.food}</td>
                  <td className="py-2.5 px-3 font-bold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {row.grams}
                  </td>
                  <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-300">{row.measure}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
