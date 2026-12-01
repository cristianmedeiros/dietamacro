import { doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import type { SubscriptionInfo } from '../types/dietamacro';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const isBillingApiConfigured = Boolean(API_BASE_URL);

// Free Beta mode: unlocks all Premium AI features for everyone to measure real usage
// Flip to false when ready to enforce the R$ 19,90/mês Asaas paywall
export const FREE_BETA_MODE = true;

export const FREE_SUBSCRIPTION: SubscriptionInfo = {
  status: 'inactive',
  plan: 'free',
  priceBrl: 0,
};

export function isPremiumActive(sub: SubscriptionInfo | null | undefined): boolean {
  if (FREE_BETA_MODE) return true;
  return sub?.status === 'active';
}

export function subscribeToSubscription(
  uid: string,
  onUpdate: (sub: SubscriptionInfo) => void
): Unsubscribe {
  if (!db) {
    onUpdate(FREE_SUBSCRIPTION);
    return () => {};
  }
  const subRef = doc(db, 'users', uid, 'billing', 'subscription');
  return onSnapshot(
    subRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as SubscriptionInfo);
      } else {
        onUpdate(FREE_SUBSCRIPTION);
      }
    },
    (err) => {
      console.error('Erro ao escutar assinatura:', err);
      onUpdate(FREE_SUBSCRIPTION);
    }
  );
}

export async function startAsaasCheckout(
  idToken: string,
  params: {
    name: string;
    cpfCnpj: string;
    billingType: 'PIX' | 'CREDIT_CARD' | 'UNDEFINED';
  }
): Promise<{ invoiceUrl: string; subscriptionId: string }> {
  if (!API_BASE_URL) {
    throw new Error('Backend de pagamentos (VITE_API_BASE_URL) ainda não configurado.');
  }

  const res = await fetch(`${API_BASE_URL}/api/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(params),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro ao criar cobrança Asaas (HTTP ${res.status}).`);
  }
  return data as { invoiceUrl: string; subscriptionId: string };
}

export async function cancelAsaasSubscription(idToken: string): Promise<void> {
  if (!API_BASE_URL) {
    throw new Error('Backend de pagamentos (VITE_API_BASE_URL) ainda não configurado.');
  }

  const res = await fetch(`${API_BASE_URL}/api/subscription/cancel`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro ao cancelar assinatura (HTTP ${res.status}).`);
  }
}

export async function scanMealViaPremiumProxy(
  idToken: string | null,
  payload: {
    imageBase64: string;
    imageMimeType: string;
    missingContext: string;
  }
) {
  if (!API_BASE_URL) {
    throw new Error('Backend de IA não configurado.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;

  const res = await fetch(`${API_BASE_URL}/api/ai/scan-meal`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro ao analisar foto via IA (HTTP ${res.status}).`);
  }
  return data as {
    ingredients: {
      name: string;
      estimatedGrams: number;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      confidenceNotes?: string;
    }[];
    mealSummaryNote?: string;
  };
}

export async function enhancePlanViaProxy(
  idToken: string | null,
  prompt: string
): Promise<{
  clinicalSummary?: string;
  goldenRules?: string[];
  snackSwaps?: { title: string; description: string; macros: string }[];
}> {
  if (!API_BASE_URL) {
    throw new Error('Backend de IA não configurado.');
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;

  const res = await fetch(`${API_BASE_URL}/api/ai/enhance-plan`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro ao personalizar plano via IA (HTTP ${res.status}).`);
  }
  return data;
}
