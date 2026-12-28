import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from '@capacitor/local-notifications';
import type {
  HealthWorkoutSummary,
  NotificationPreferences,
} from '../types/dietamacro';
import type { PhysiologyContext } from './physiologyEngine';

const isNative = Capacitor.isNativePlatform();

const NOTIF_IDS = {
  MORNING_BRIEF: 1001,
  AFTERNOON_GAP: 1002,
  EVENING_CHECKIN: 1003,
  POST_WORKOUT: 1004,
  WEEKLY_SUNDAY: 1005,
} as const;

const NOTIFIED_WORKOUTS_KEY = 'dietamacro_notified_workouts_v1';

export type NotificationActionType =
  | 'morning_brief'
  | 'afternoon_gap'
  | 'evening_checkin'
  | 'post_workout'
  | 'weekly_sunday';

function parseHHMM(hhmm: string, fallbackHour: number, fallbackMinute: number) {
  const parts = (hhmm || '').split(':').map((n) => parseInt(n, 10));
  const hour = Number.isFinite(parts[0]) && parts[0] >= 0 && parts[0] <= 23 ? parts[0] : fallbackHour;
  const minute =
    Number.isFinite(parts[1]) && parts[1] >= 0 && parts[1] <= 59 ? parts[1] : fallbackMinute;
  return { hour, minute };
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNative) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch (err) {
    console.warn('Falha ao solicitar permissão de notificações:', err);
    return false;
  }
}

export async function syncAccountabilityNotifications(
  prefs: NotificationPreferences,
  physiology?: PhysiologyContext
): Promise<{ granted: boolean; scheduledCount: number }> {
  if (!isNative) return { granted: false, scheduledCount: 0 };

  try {
    // Cancel previously managed repeating slots cleanly before rescheduling
    await LocalNotifications.cancel({
      notifications: [
        { id: NOTIF_IDS.MORNING_BRIEF },
        { id: NOTIF_IDS.AFTERNOON_GAP },
        { id: NOTIF_IDS.EVENING_CHECKIN },
        { id: NOTIF_IDS.WEEKLY_SUNDAY },
      ],
    });

    if (!prefs.enabled) {
      return { granted: true, scheduledCount: 0 };
    }

    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      return { granted: false, scheduledCount: 0 };
    }

    const notifications: LocalNotificationSchema[] = [];

    if (prefs.morningBrief) {
      const { hour, minute } = parseHHMM(prefs.morningTime, 7, 30);
      notifications.push({
        id: NOTIF_IDS.MORNING_BRIEF,
        title: 'Briefing Diário do Copiloto',
        body: physiology
          ? `Meta base ${physiology.adaptiveTargets.kcal} kcal • ${physiology.adaptiveTargets.p}g proteína. Abra para ver sono, recuperação e o próximo passo.`
          : 'Veja sua recuperação, tendência de peso EWMA e a meta adaptada de hoje.',
        schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { action: 'morning_brief' satisfies NotificationActionType },
      });
    }

    if (prefs.afternoonGap) {
      const { hour, minute } = parseHHMM(prefs.afternoonTime, 15, 30);
      const remainingP = physiology
        ? Math.max(0, Math.round(physiology.adaptiveTargets.p - physiology.todayIntake.p))
        : null;
      notifications.push({
        id: NOTIF_IDS.AFTERNOON_GAP,
        title: 'Check de Meio da Tarde',
        body:
          remainingP !== null && remainingP > 45
            ? `Faltam ~${remainingP}g de proteína hoje. Que tal um lanche proteico para não acumular à noite?`
            : 'Como estão proteína, água e passos até agora? 10 segundos para conferir o ritmo.',
        schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { action: 'afternoon_gap' satisfies NotificationActionType },
      });
    }

    if (prefs.eveningCheckin) {
      const { hour, minute } = parseHHMM(prefs.eveningTime, 20, 30);
      notifications.push({
        id: NOTIF_IDS.EVENING_CHECKIN,
        title: 'Check-in de 10s da Noite',
        body: 'Faltou registrar alguma refeição hoje? Fale ou digite rápido para manter seu TDEE real calibrado.',
        schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { action: 'evening_checkin' satisfies NotificationActionType },
      });
    }

    if (prefs.weeklySunday) {
      const { hour, minute } = parseHHMM(prefs.weeklyTime, 10, 0);
      notifications.push({
        id: NOTIF_IDS.WEEKLY_SUNDAY,
        title: 'Revisão Semanal Adaptativa',
        body: 'Seu resumo da semana (peso EWMA, composição, treinos e sono) está pronto para revisão em 1 toque.',
        schedule: { on: { weekday: 1, hour, minute }, repeats: true, allowWhileIdle: true },
        extra: { action: 'weekly_sunday' satisfies NotificationActionType },
      });
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }

    return { granted: true, scheduledCount: notifications.length };
  } catch (err) {
    console.warn('Falha ao agendar notificações locais:', err);
    return { granted: false, scheduledCount: 0 };
  }
}

/**
 * Fires a deduplicated Post-Workout Fueling notification when a new band workout syncs today.
 */
export async function notifyPostWorkoutIfNew(
  workouts: HealthWorkoutSummary[],
  physiology: PhysiologyContext,
  prefs: NotificationPreferences
): Promise<void> {
  if (!isNative || !prefs.enabled || !prefs.postWorkout || workouts.length === 0) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const seenRaw = localStorage.getItem(NOTIFIED_WORKOUTS_KEY);
    const seen: string[] = seenRaw ? (JSON.parse(seenRaw) as string[]) : [];
    const seenSet = new Set(seen);

    const latest = workouts[workouts.length - 1];
    const key = latest.id || `${latest.type}-${latest.startDate}`;
    if (seenSet.has(key)) return;

    seenSet.add(key);
    localStorage.setItem(NOTIFIED_WORKOUTS_KEY, JSON.stringify([...seenSet].slice(-30)));

    const deltaText =
      physiology.adaptiveTargets.deltaKcal > 0
        ? `Meta ajustada em +${physiology.adaptiveTargets.deltaKcal} kcal (total ${physiology.adaptiveTargets.kcal} kcal).`
        : `Meta do dia: ${physiology.adaptiveTargets.kcal} kcal.`;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: NOTIF_IDS.POST_WORKOUT,
          title: `Treino sincronizado (${latest.durationMin} min)`,
          body: `${deltaText} Priorize 30–40g de proteína e carboidrato na próxima refeição.`,
          schedule: { at: new Date(Date.now() + 3000) },
          extra: { action: 'post_workout' satisfies NotificationActionType },
        },
      ],
    });
  } catch (err) {
    console.warn('Falha ao notificar pós-treino:', err);
  }
}

export async function registerNotificationTapListener(
  onAction: (action: NotificationActionType) => void
): Promise<() => void> {
  if (!isNative) return () => {};
  try {
    const handle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        const action = event.notification?.extra?.action as NotificationActionType | undefined;
        if (action) onAction(action);
      }
    );
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
