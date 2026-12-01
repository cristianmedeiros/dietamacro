import { Capacitor } from '@capacitor/core';
import { Health, type AuthorizationStatus } from '@capgo/capacitor-health';

export const isNativePlatform = Capacitor.isNativePlatform();

const READ_SCOPES = ['steps', 'weight', 'calories', 'workouts'] as const;
const WRITE_SCOPES = ['dietaryEnergyConsumed', 'dietaryProtein', 'dietaryWater', 'weight'] as const;

export async function checkHealthAvailability(): Promise<{
  available: boolean;
  platform: string;
  reason?: string;
}> {
  if (!isNativePlatform) {
    return {
      available: false,
      platform: 'web',
      reason: 'Disponível no aplicativo nativo Android (Health Connect) ou iOS (Apple Health).',
    };
  }
  try {
    const res = await Health.isAvailable();
    return {
      available: res.available,
      platform: res.platform || Capacitor.getPlatform(),
      reason: res.reason,
    };
  } catch (err) {
    return {
      available: false,
      platform: Capacitor.getPlatform(),
      reason: err instanceof Error ? err.message : 'Health Connect indisponível.',
    };
  }
}

export async function requestHealthPermissions(): Promise<AuthorizationStatus> {
  return Health.requestAuthorization({
    read: [...READ_SCOPES],
    write: [...WRITE_SCOPES],
  });
}

export async function readHealthDaySummary(isoDate: string): Promise<{
  steps: number;
  weightKg?: number;
}> {
  if (!isNativePlatform) return { steps: 0 };

  const startDate = `${isoDate}T00:00:00.000Z`;
  const endDate = `${isoDate}T23:59:59.999Z`;

  let steps = 0;
  let weightKg: number | undefined;

  try {
    const agg = await Health.queryAggregated({
      dataType: 'steps',
      startDate,
      endDate,
      bucket: 'day',
      aggregation: 'sum',
    });
    if (agg.samples.length > 0) {
      steps = Math.round(agg.samples.reduce((sum, s) => sum + (s.value || 0), 0));
    }
  } catch (err) {
    console.warn('Falha ao ler passos do Health Connect:', err);
  }

  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const weights = await Health.readSamples({
      dataType: 'weight',
      startDate: thirtyDaysAgo,
      endDate: new Date().toISOString(),
      limit: 1,
      ascending: false,
    });
    if (weights.samples.length > 0 && weights.samples[0].value > 0) {
      weightKg = Math.round(weights.samples[0].value * 10) / 10;
    }
  } catch (err) {
    console.warn('Falha ao ler peso do Health Connect:', err);
  }

  return { steps, weightKg };
}

export async function writeNutritionToHealth(kcal: number, proteinG: number): Promise<void> {
  if (!isNativePlatform) return;
  const now = new Date().toISOString();
  try {
    if (kcal > 0) {
      await Health.saveSample({
        dataType: 'dietaryEnergyConsumed',
        value: kcal,
        unit: 'kilocalorie',
        startDate: now,
        endDate: now,
      });
    }
    if (proteinG > 0) {
      await Health.saveSample({
        dataType: 'dietaryProtein',
        value: proteinG,
        unit: 'gram',
        startDate: now,
        endDate: now,
      });
    }
  } catch (err) {
    console.warn('Falha ao enviar nutrição para Health Connect:', err);
  }
}

export async function writeWaterToHealth(ml: number): Promise<void> {
  if (!isNativePlatform || ml <= 0) return;
  const now = new Date().toISOString();
  try {
    await Health.saveSample({
      dataType: 'dietaryWater',
      value: Math.round((ml / 1000) * 1000) / 1000,
      unit: 'liter',
      startDate: now,
      endDate: now,
    });
  } catch (err) {
    console.warn('Falha ao enviar água para Health Connect:', err);
  }
}

export async function openHealthConnectSettings(): Promise<void> {
  if (!isNativePlatform) return;
  await Health.openHealthConnectSettings();
}
