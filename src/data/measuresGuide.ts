export interface HandMeasureItem {
  part: string;
  measures: string;
  equivalence: string;
  emoji: string;
}

export interface HouseholdConversionRow {
  category: 'Proteínas & Queijos' | 'Arroz, Feijão & Raízes' | 'Pães, Frutas & Gorduras';
  food: string;
  grams: string;
  measure: string;
}

export const HAND_MEASURES: HandMeasureItem[] = [
  {
    emoji: '✋',
    part: '1 Palma aberta (sem os dedos, espessura de baralho)',
    measures: 'Carnes grelhadas (frango, bovina, suína)',
    equivalence: '~110g de carne pronta. Para 165g–175g, use 1,5 palma.',
  },
  {
    emoji: '👐',
    part: '2 Palmas rasas',
    measures: 'Filés de peixe branco (tilápia, merluza)',
    equivalence: '~200g de peixe grelhado (filés mais finos e hidratados).',
  },
  {
    emoji: '✊',
    part: '1 Punho fechado',
    measures: 'Arroz, macarrão, batata ou raízes cozidas',
    equivalence: '~140g de carboidrato cozido (5 colheres de sopa cheias).',
  },
  {
    emoji: '👍',
    part: '1 Polegar inteiro (base à ponta)',
    measures: 'Queijo minas frescal / branco',
    equivalence: '~22g a 25g. Logo, 2 polegares = ~45g (2 fatias médias).',
  },
  {
    emoji: '👆',
    part: 'Ponta do polegar (1ª dobra à ponta)',
    measures: 'Azeite, requeijão light ou pasta de amendoim',
    equivalence: '~1 colher de sopa (13 ml de azeite ou 15g de pasta/requeijão).',
  },
  {
    emoji: '🤲',
    part: '1 Mão em concha',
    measures: 'Aveia em flocos, sementes ou grão-de-bico',
    equivalence: '~30g a 40g (1 punhado cheio na palma curvada).',
  },
];

export const HOUSEHOLD_CONVERSIONS: HouseholdConversionRow[] = [
  // Proteínas & Queijos
  {
    category: 'Proteínas & Queijos',
    food: 'Peito de frango, Patinho, Alcatra ou Lombo (bife/filé)',
    grams: '165g–175g',
    measure: '1 filé grande + 1 pequeno (1,5 palma) ou 7 col. sopa em cubos',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Patinho moído ou Frango desfiado (Almoço/Jantar)',
    grams: '165g–175g',
    measure: '6 a 7 col. sopa cheias (2 col. grandes de servir)',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Frango desfiado ou Carne moída (Lanche/Café)',
    grams: '70g',
    measure: '3 col. sopa cheias',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Atum sólido em água (escorrido)',
    grams: '70g–80g',
    measure: '1/2 lata padrão bem escorrida ou 3 col. sopa cheias',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Filé de tilápia, merluza ou pescada',
    grams: '200g',
    measure: '2 filés médios inteiros pós-grelha (2 palmas rasas)',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Sobrecoxa de frango desossada sem pele',
    grams: '150g',
    measure: '2 unidades médias assadas',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Queijo minas frescal / branco',
    grams: '20g / 45g / 100g',
    measure: '1 fatia fina (20g) | 2 fatias médias (45g) | 4 fatias (100g)',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Ricota fresca',
    grams: '50g / 120g',
    measure: '2 col. sopa cheias (50g) | 5 col. sopa ou 1 fatia grossa (120g)',
  },
  {
    category: 'Proteínas & Queijos',
    food: 'Requeijão light',
    grams: '15g',
    measure: '1 col. sopa rasa ou 1 col. sobremesa cheia',
  },

  // Arroz, Feijão & Raízes
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Arroz branco ou integral cozido',
    grams: '100g / 140g',
    measure: '3,5 col. sopa (100g) | 5 col. sopa cheias / 1 punho (140g)',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Feijão carioca ou preto (50% grão/caldo)',
    grams: '70g / 140g',
    measure: '1/2 concha média (70g) | 1 concha média cheia (140g)',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Lentilha cozida',
    grams: '100g',
    measure: '4 col. sopa cheias (1 concha pequena drenada)',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Grão-de-bico cozido',
    grams: '80g',
    measure: '3 col. sopa bem cheias',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Purê de batata, mandioquinha ou cabotiá',
    grams: '190g–200g',
    measure: '5 col. sopa bem cheias ou 2 col. grandes de servir',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Batata inglesa cozida ou Airfryer',
    grams: '190g–200g',
    measure: '2 unidades médias ou 6 col. sopa cheias em cubos',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Mandioca (aipim), mandioquinha ou batata-doce',
    grams: '135g–140g',
    measure: '3 pedaços médios (2 dedos juntos cada) ou 4 col. sopa',
  },
  {
    category: 'Arroz, Feijão & Raízes',
    food: 'Macarrão cozido',
    grams: '140g / 200g',
    measure: '1 pegador médio cheio (140g) | 1 prato raso bem servido (200g)',
  },

  // Pães, Frutas & Gorduras
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Aveia em flocos',
    grams: '10g / 15g / 30g / 40g',
    measure: '1 col. rasa (10g) | 1 cheia (15g) | 2 cheias (30g) | 3 cheias (40g)',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Goma de tapioca',
    grams: '50g',
    measure: '2,5 col. sopa cheias',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Pão francês sem miolo',
    grams: '40g',
    measure: '1 unidade padrão retirando o miolo',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Bolo caseiro simples (fubá, cenoura, laranja)',
    grams: '50g',
    measure: '1 fatia pequena (tam. cartão de crédito, 1,5 dedo espessura)',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Banana prata / Maçã / Pera',
    grams: '80g–130g',
    measure: '1 unidade média (bola de tênis para maçã/pera)',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Mamão Formosa ou Papaia',
    grams: '160g–180g',
    measure: '1 fatia média de Formosa (2 dedos) ou 1/2 Papaia médio',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Azeite de oliva extravirgem',
    grams: '13 ml',
    measure: '1 col. sopa cheia (2 voltas completas pelo prato)',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Abacate natural',
    grams: '45g',
    measure: '2 col. sopa cheias (1 fatia fina longitudinal)',
  },
  {
    category: 'Pães, Frutas & Gorduras',
    food: 'Oleaginosas sem sal (castanhas / nozes / amêndoas)',
    grams: '15g',
    measure: '3 castanhas-do-pará OU 3 nozes OU 12 amêndoas',
  },
];
