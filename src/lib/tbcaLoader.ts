import type { FoodCategory, FoodItem } from '../types/dietamacro';

export interface CompactTbcaEntry {
  c: string; // TBCA code (e.g. BRC0001C)
  n: string; // Name
  g: string; // Group
  k: number; // kcal per 100g
  p: number; // protein g per 100g
  cb: number; // carbs g per 100g
  f: number; // fat g per 100g
  fb?: number; // fiber g per 100g
  na?: number; // sodium mg per 100g
  ch?: number; // cholesterol mg per 100g
  m?: string; // optional household measure
}

let cachedTbca: FoodItem[] | null = null;
let inflight: Promise<FoodItem[]> | null = null;

function mapTbcaGroup(group: string): FoodCategory {
  const g = group.toLowerCase();
  if (g.includes('carne') || g.includes('pescado') || g.includes('ovo') || g.includes('aves')) {
    return 'Proteína';
  }
  if (g.includes('leite') || g.includes('latic')) {
    return 'Laticínio';
  }
  if (g.includes('leguminosa')) {
    return 'Leguminosa';
  }
  if (g.includes('fruta')) {
    return 'Fruta';
  }
  if (g.includes('vegeta') || g.includes('hortal') || g.includes('verdura')) {
    return 'Verdura/Legume';
  }
  if (g.includes('óleo') || g.includes('oleo') || g.includes('gordura') || g.includes('nozes') || g.includes('semente')) {
    return 'Gordura Boa';
  }
  if (g.includes('bebida') || g.includes('doce') || g.includes('açúcar') || g.includes('fast')) {
    return 'Fim de Semana';
  }
  return 'Carboidrato';
}

export async function loadTbcaFoods(): Promise<FoodItem[]> {
  if (cachedTbca) return cachedTbca;
  if (inflight) return inflight;

  inflight = fetch('./data/tbca.json')
    .then(async (res) => {
      if (!res.ok) return [];
      const raw = (await res.json()) as CompactTbcaEntry[];
      if (!Array.isArray(raw)) return [];
      cachedTbca = raw.map((item) => ({
        id: `tbca-${item.c}`,
        name: item.n,
        category: mapTbcaGroup(item.g || ''),
        baseQty: 100,
        unit: 'g',
        step: 25,
        householdMeasure: item.m || `${item.g || 'TBCA'} • 100g`,
        kcal: item.k,
        p: item.p,
        c: item.cb,
        f: item.f,
        fiber: item.fb,
        sodium: item.na,
        cholesterol: item.ch,
        source: 'TACO',
      }));
      return cachedTbca;
    })
    .catch(() => [])
    .finally(() => {
      inflight = null;
    });

  return inflight;
}
