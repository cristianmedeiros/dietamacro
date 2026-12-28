import React, { useState } from 'react';
import {
  Brain,
  CalendarClock,
  Heart,
  NotebookText,
  Plus,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  MealSectionId,
  PersonalMemory,
  UsualMealMemory,
} from '../types/dietamacro';
import { ModalDialog } from './ModalDialog';

interface PersonalMemoryModalProps {
  open: boolean;
  memory: PersonalMemory;
  onClose: () => void;
  onUpdateMemory: (next: PersonalMemory) => void;
  onQuickLogUsual: (usual: UsualMealMemory) => void;
}

const MEAL_LABELS: Record<MealSectionId, string> = {
  breakfast: 'Café',
  lunch: 'Almoço',
  snack: 'Lanche',
  dinner: 'Jantar',
};

export const PersonalMemoryModal: React.FC<PersonalMemoryModalProps> = ({
  open,
  memory,
  onClose,
  onUpdateMemory,
  onQuickLogUsual,
}) => {
  const [newPref, setNewPref] = useState('');
  const [newPattern, setNewPattern] = useState('');

  const handleAddPref = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newPref.trim();
    if (!text) return;
    onUpdateMemory({
      ...memory,
      preferences: [text, ...memory.preferences],
    });
    setNewPref('');
  };

  const handleAddPattern = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newPattern.trim();
    if (!text) return;
    onUpdateMemory({
      ...memory,
      patterns: [text, ...memory.patterns],
    });
    setNewPattern('');
  };

  const handleDeleteUsual = (id: string) => {
    onUpdateMemory({
      ...memory,
      usualMeals: memory.usualMeals.filter((u) => u.id !== id),
    });
  };

  const handleDeletePref = (idx: number) => {
    onUpdateMemory({
      ...memory,
      preferences: memory.preferences.filter((_, i) => i !== idx),
    });
  };

  const handleDeletePattern = (idx: number) => {
    onUpdateMemory({
      ...memory,
      patterns: memory.patterns.filter((_, i) => i !== idx),
    });
  };

  const handleDeleteNote = (id: string) => {
    onUpdateMemory({
      ...memory,
      coachNotes: memory.coachNotes.filter((n) => n.id !== id),
    });
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy="personal-memory-title"
      maxWidthClass="max-w-2xl"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <h2 id="personal-memory-title" className="text-base font-extrabold">
              Memória Pessoal do Copiloto
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tudo o que a IA lembra sobre seus hábitos — transparente e editável por você.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar memória pessoal"
          className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="p-5 overflow-y-auto space-y-6">
        {/* 1. Usual Meals */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-emerald-500" />
              <span>Refeições Habituais ({memory.usualMeals.length})</span>
            </h3>
            <span className="text-[11px] text-slate-400">Aprendidas automaticamente</span>
          </div>

          {memory.usualMeals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              Conforme você registra refeições pelo Copiloto ou Foto IA, seus pratos mais frequentes aparecem aqui para registro em 1 toque ou por voz (“meu café de sempre”).
            </p>
          ) : (
            <div className="space-y-2">
              {memory.usualMeals.map((usual) => {
                const totalKcal = usual.items.reduce((s, it) => s + it.kcal, 0);
                const totalP = Math.round(usual.items.reduce((s, it) => s + it.p, 0) * 10) / 10;
                return (
                  <div
                    key={usual.id}
                    className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold truncate">{usual.label}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {MEAL_LABELS[usual.mealSection]}
                        </span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {usual.usageCount}x
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {totalKcal} kcal • {totalP}g proteína • {usual.items.length} item(ns)
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onQuickLogUsual(usual);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                      >
                        Registrar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUsual(usual.id)}
                        aria-label={`Remover ${usual.label}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Preferences */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-500" />
            <span>Preferências Alimentares</span>
          </h3>
          <form onSubmit={handleAddPref} className="flex gap-2">
            <input
              type="text"
              value={newPref}
              onChange={(e) => setNewPref(e.target.value)}
              placeholder="Ex.: Café sem açúcar, prefiro frango/ovo no almoço"
              className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newPref.trim()}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </form>
          {memory.preferences.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {memory.preferences.map((pref, idx) => (
                <span
                  key={`${pref}-${idx}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <span>{pref}</span>
                  <button
                    type="button"
                    onClick={() => handleDeletePref(idx)}
                    aria-label={`Remover preferência ${pref}`}
                    className="text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* 3. Routine Patterns */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
            <span>Padrões de Rotina</span>
          </h3>
          <form onSubmit={handleAddPattern} className="flex gap-2">
            <input
              type="text"
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              placeholder="Ex.: Treino de força às 7h, sexta à noite costuma ter social"
              className="flex-1 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newPattern.trim()}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </form>
          {memory.patterns.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {memory.patterns.map((pat, idx) => (
                <span
                  key={`${pat}-${idx}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-800 dark:text-amber-300"
                >
                  <span>{pat}</span>
                  <button
                    type="button"
                    onClick={() => handleDeletePattern(idx)}
                    aria-label={`Remover padrão ${pat}`}
                    className="text-amber-600/70 hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* 4. Coach Notes */}
        {memory.coachNotes.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <NotebookText className="w-3.5 h-3.5 text-indigo-400" />
              <span>Notas dos Check-ins Semanais</span>
            </h3>
            <div className="space-y-1.5">
              {memory.coachNotes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-start justify-between gap-2"
                >
                  <div className="text-xs">
                    <span className="text-[10px] font-bold text-slate-400 block">{note.date}</span>
                    <p className="text-slate-700 dark:text-slate-200 mt-0.5">{note.text}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(note.id)}
                    aria-label="Remover nota"
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </ModalDialog>
  );
};
