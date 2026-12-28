import posthog from 'posthog-js';

const POSTHOG_KEY = (import.meta.env.VITE_POSTHOG_KEY || '').trim();
const POSTHOG_HOST = (import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com').trim();

export const isPostHogConfigured = Boolean(POSTHOG_KEY);

let initialized = false;

export function initAnalytics(): void {
  if (initialized || !POSTHOG_KEY) return;
  posthog.init(POSTHOG_KEY, {
    api_host: POSTHOG_HOST,
    person_profiles: 'identified_only',
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: '[data-ph-mask]',
    },
  });
  initialized = true;
}

export function identifyUser(
  uid: string,
  properties?: { email?: string | null; is_premium?: boolean }
): void {
  if (!initialized) return;
  posthog.identify(uid, {
    ...(properties?.email ? { email: properties.email } : {}),
    ...(typeof properties?.is_premium === 'boolean' ? { is_premium: properties.is_premium } : {}),
  });
}

export function resetAnalytics(): void {
  if (!initialized) return;
  posthog.reset();
}

export type AnalyticsEventName =
  | 'tab_viewed'
  | 'onboarding_started'
  | 'onboarding_completed'
  | 'food_logged'
  | 'meal_block_saved'
  | 'ai_scan_opened'
  | 'ai_scan_analyzed'
  | 'ai_scan_committed'
  | 'anamnese_ai_enhanced'
  | 'preset_switched'
  | 'goal_mode_changed'
  | 'ai_command_sent'
  | 'weekly_checkin_completed'
  | 'water_logged'
  | 'fasting_toggled';

export function trackEvent(
  event: AnalyticsEventName,
  properties?: Record<string, string | number | boolean | null | undefined>
): void {
  if (!initialized) return;
  posthog.capture(event, properties);
}
