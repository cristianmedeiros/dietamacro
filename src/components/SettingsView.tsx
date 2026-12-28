import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Cloud,
  CloudOff,
  Crown,
  Download,
  ExternalLink,
  Key,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AppState,
  NotificationPreferences,
  SubscriptionInfo,
} from '../types/dietamacro';
import {
  cancelAsaasSubscription,
  FREE_BETA_MODE,
  isBillingApiConfigured,
  isPremiumActive,
} from '../lib/billing';
import {
  isNativePlatform,
  openHealthConnectSettings,
  requestHealthPermissions,
} from '../lib/healthSync';
import { getTodayIso, parseImportedBackup } from '../lib/storage';

interface SettingsViewProps {
  state: AppState;
  user: User | null;
  subscription: SubscriptionInfo;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';
  onOpenAuth: () => void;
  onOpenPremium: () => void;
  onSyncHealthConnect: () => Promise<{
    daysSynced: number;
    steps: number;
    weightKg?: number;
    bodyFatPercent?: number;
    sleepMinutes?: number;
    workoutsCount: number;
  }>;
  onSignOut: () => void;
  onUpdateTargets: (targets: AppState['targets']) => void;
  onUpdateNotifications: (prefs: NotificationPreferences) => Promise<{ granted: boolean; scheduledCount: number }>;
  onUpdateGeminiKey: (key: string) => void;
  onToggleTheme: () => void;
  onImportState: (nextState: AppState) => void;
  onResetAll: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  user,
  subscription,
  syncStatus,
  onOpenAuth,
  onOpenPremium,
  onSyncHealthConnect,
  onSignOut,
  onUpdateTargets,
  onUpdateNotifications,
  onUpdateGeminiKey,
  onToggleTheme,
  onImportState,
  onResetAll,
}) => {
  const [syncKcal, setSyncKcal] = useState(true);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [cancelingSub, setCancelingSub] = useState(false);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthMsg, setHealthMsg] = useState<string | null>(null);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const isPremium = isPremiumActive(subscription);

  const handleUpdateNotifs = async (patch: Partial<NotificationPreferences>) => {
    const next: NotificationPreferences = { ...state.notifications, ...patch };
    const res = await onUpdateNotifications(next);
    if (isNativePlatform) {
      setNotifMsg(
        !next.enabled
          ? 'Notificações pausadas.'
          : res.granted
          ? `${res.scheduledCount} check-in(s) agendados no Android.`
          : 'Permita notificações nas configurações do Android.'
      );
    } else {
      setNotifMsg('Preferências salvas (os alertas locais disparam no APK Android).');
    }
  };

  const handleConnectHealth = async () => {
    setHealthBusy(true);
    setHealthMsg(null);
    try {
      await requestHealthPermissions();
      const synced = await onSyncHealthConnect();
      const parts = [
        `${synced.daysSynced}d sincronizados`,
        `${synced.steps.toLocaleString('pt-BR')} passos`,
        synced.sleepMinutes
          ? `sono ${Math.floor(synced.sleepMinutes / 60)}h${String(synced.sleepMinutes % 60).padStart(2, '0')}`
          : null,
        synced.workoutsCount > 0 ? `${synced.workoutsCount} treino(s)` : null,
        synced.weightKg ? `${synced.weightKg} kg` : null,
        synced.bodyFatPercent ? `${synced.bodyFatPercent}% BF` : null,
      ].filter(Boolean);
      setHealthMsg(`Sincronizado! ${parts.join(' • ')}.`);
    } catch (err) {
      setHealthMsg(
        err instanceof Error ? err.message : 'Não foi possível conectar ao Health Connect.'
      );
    } finally {
      setHealthBusy(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!user) return;
    setCancelingSub(true);
    setCancelMsg(null);
    try {
      const idToken = await user.getIdToken();
      await cancelAsaasSubscription(idToken);
      setCancelMsg('Assinatura cancelada com sucesso no Asaas.');
    } catch (err) {
      setCancelMsg(err instanceof Error ? err.message : 'Erro ao cancelar assinatura.');
    } finally {
      setCancelingSub(false);
    }
  };

  const handleTargetField = (field: keyof AppState['targets'], raw: string) => {
    const val = Math.max(0, parseInt(raw, 10) || 0);
    const next = { ...state.targets, [field]: val };
    if (syncKcal && (field === 'p' || field === 'c' || field === 'f')) {
      next.kcal = Math.round(next.p * 4 + next.c * 4 + next.f * 9);
    }
    onUpdateTargets(next);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DietaMacro_Backup_${getTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const result = parseImportedBackup(String(ev.target?.result || ''), state);
        onImportState(result.state);
        setImportStatus({ ok: true, msg: result.summary });
      } catch (err) {
        setImportStatus({
          ok: false,
          msg: err instanceof Error ? err.message : 'Erro ao ler o arquivo JSON.',
        });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Account & Cloud Sync Card */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              user
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {user ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5" />}
          </div>
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2 flex-wrap">
              <span>{user ? user.displayName || user.email : 'Modo Local (Convidado)'}</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  syncStatus === 'synced'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : syncStatus === 'syncing'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : syncStatus === 'error'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {syncStatus === 'synced'
                  ? 'Sincronizado (Firestore)'
                  : syncStatus === 'syncing'
                  ? 'Sincronizando...'
                  : syncStatus === 'error'
                  ? 'Erro de sincronização'
                  : 'Apenas neste dispositivo'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user
                ? `Conectado como ${user.email}. Seus dias, metas e anamnese sincronizam automaticamente entre celular e computador.`
                : 'Entre com Google ou E-mail para sincronizar seu diário e anamnese em múltiplos dispositivos gratuitamente (Firebase).'}
            </p>
          </div>
        </div>

        {user ? (
          <button
            type="button"
            onClick={onSignOut}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair da Conta</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Entrar / Criar Conta</span>
          </button>
        )}
      </section>

      {/* Subscription & Plan Card (Asaas) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isPremium
                ? 'bg-amber-400/20 text-amber-500'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
            }`}
          >
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2 flex-wrap">
              <span>
                {FREE_BETA_MODE
                  ? 'Acesso Beta Aberto'
                  : isPremium
                  ? 'DietaMacro Premium'
                  : 'Plano Gratuito'}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isPremium
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : subscription.status === 'pending'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                }`}
              >
                {FREE_BETA_MODE
                  ? 'Todos os recursos IA liberados grátis'
                  : isPremium
                  ? 'Ativo • R$ 19,90/mês'
                  : subscription.status === 'pending'
                  ? 'Pagamento pendente'
                  : 'Rastreamento manual grátis'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {FREE_BETA_MODE
                ? 'Durante o período beta, Foto IA e Personalização com IA estão liberados gratuitamente para todos os usuários — sem precisar de chave API.'
                : isPremium
                ? `Cobrança mensal via Asaas${subscription.nextDueDate ? ` • Próximo vencimento: ${subscription.nextDueDate}` : ''}. Foto IA e recursos IA liberados.`
                : 'Anamnese, Tabela BR (5.873 alimentos), Refeições e Progresso são grátis para sempre. Assine o Premium (R$ 19,90/mês) para Foto IA e recursos IA.'}
            </p>
            {cancelMsg && (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                {cancelMsg}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {subscription.invoiceUrl && (isPremium || subscription.status === 'pending') && (
            <a
              href={subscription.invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>Fatura Asaas</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          {!FREE_BETA_MODE && isPremium ? (
            <button
              type="button"
              disabled={cancelingSub}
              onClick={handleCancelSubscription}
              className="px-3.5 py-2 rounded-xl border border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {cancelingSub && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Cancelar Assinatura</span>
            </button>
          ) : !FREE_BETA_MODE ? (
            <button
              type="button"
              onClick={onOpenPremium}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5 text-amber-300" />
              <span>Assinar Premium (R$ 19,90)</span>
            </button>
          ) : null}
        </div>
      </section>

      {/* Health Connect / Apple Health Integration */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2 flex-wrap">
              <span>Health Connect (Android)</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                {isNativePlatform ? 'App Nativo Detectado' : 'Disponível no App Android'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isNativePlatform
                ? 'Cruza 14 dias de passos, sono, treinos, FCR, HRV, peso e % de gordura (smart band + balança) para adaptar suas metas e envia sua nutrição de volta.'
                : 'Instale o APK nativo do DietaMacro no Android para cruzar smart band e balança via Health Connect.'}
            </p>
            {healthMsg && (
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                {healthMsg}
              </p>
            )}
          </div>
        </div>

        {isNativePlatform && (
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              disabled={healthBusy}
              onClick={handleConnectHealth}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {healthBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Conectar & Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={() => openHealthConnectSettings()}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
            >
              Permissões
            </button>
          </div>
        )}
      </section>

      {/* Active Accountability Notifications */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2 flex-wrap">
                <span>Check-ins & Notificações Ativas</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                  {state.notifications.enabled ? 'Ativo' : 'Pausado'}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Lembretes locais objetivos no Android para briefing matinal, lacunas da tarde, pós-treino, fechamento da noite e revisão de domingo.
              </p>
              {notifMsg && (
                <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                  {notifMsg}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleUpdateNotifs({ enabled: !state.notifications.enabled })}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              state.notifications.enabled
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {state.notifications.enabled ? 'Ativado' : 'Ativar'}
          </button>
        </div>

        {state.notifications.enabled && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {(
              [
                {
                  toggleKey: 'morningBrief',
                  timeKey: 'morningTime',
                  label: 'Briefing Matinal',
                  hint: 'Sono, recuperação e meta do dia',
                },
                {
                  toggleKey: 'afternoonGap',
                  timeKey: 'afternoonTime',
                  label: 'Check de Meio da Tarde',
                  hint: 'Alerta de proteína, água e passos',
                },
                {
                  toggleKey: 'eveningCheckin',
                  timeKey: 'eveningTime',
                  label: 'Check-in de 10s da Noite',
                  hint: 'Fechar refeições pendentes p/ TDEE',
                },
                {
                  toggleKey: 'weeklySunday',
                  timeKey: 'weeklyTime',
                  label: 'Revisão Semanal (Domingo)',
                  hint: 'Ajuste adaptativo em 1 toque',
                },
              ] as const
            ).map((row) => (
              <div
                key={row.toggleKey}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2.5"
              >
                <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={state.notifications[row.toggleKey]}
                    onChange={(e) => void handleUpdateNotifs({ [row.toggleKey]: e.target.checked })}
                    className="mt-0.5 accent-emerald-600"
                  />
                  <span className="min-w-0">
                    <span className="text-xs font-bold block">{row.label}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                      {row.hint}
                    </span>
                  </span>
                </label>
                <input
                  type="time"
                  value={state.notifications[row.timeKey]}
                  disabled={!state.notifications[row.toggleKey]}
                  onChange={(e) => void handleUpdateNotifs({ [row.timeKey]: e.target.value })}
                  className="rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 px-2 py-1 text-xs font-bold tabular-nums disabled:opacity-40"
                />
              </div>
            ))}

            <div className="sm:col-span-2 flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={state.notifications.postWorkout}
                  onChange={(e) => void handleUpdateNotifs({ postWorkout: e.target.checked })}
                  className="mt-0.5 accent-emerald-600"
                />
                <span>
                  <span className="text-xs font-bold block">Recuperação Pós-Treino (Automático)</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    Avisa a nova meta adaptada assim que um treino da smart band sincroniza no Health Connect.
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Privacy Banner (MacroFlow Philosophy) */}
      <section className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <p className="text-xs text-emerald-800/90 dark:text-emerald-300/90">
          <strong>Privacidade garantida:</strong> sua chave Gemini (BYOK) nunca sai do seu navegador, e no Firestore cada usuário só acessa os próprios documentos (<code>/users/&#123;uid&#125;</code>).
        </p>
      </section>

      {/* Manual Targets */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Sliders className="w-4 h-4 text-emerald-500" />
            <span>Ajuste Manual de Metas Diárias</span>
          </h3>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={syncKcal}
              onChange={(e) => setSyncKcal(e.target.checked)}
              className="rounded accent-emerald-600"
            />
            <span>Sincronizar kcal (4P + 4C + 9G)</span>
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(
            [
              { key: 'kcal', label: 'Calorias (kcal)' },
              { key: 'p', label: 'Proteína (g)' },
              { key: 'c', label: 'Carboidrato (g)' },
              { key: 'f', label: 'Gordura (g)' },
              { key: 'waterMl', label: 'Água (ml)' },
              { key: 'fiber', label: 'Fibras (g)' },
              { key: 'sodium', label: 'Sódio máx. (mg)' },
              { key: 'steps', label: 'Passos / dia' },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800"
            >
              <label htmlFor={`set-${item.key}`} className="block text-[11px] font-semibold text-slate-500 mb-1">
                {item.label}
              </label>
              <input
                id={`set-${item.key}`}
                type="number"
                inputMode="numeric"
                value={state.targets[item.key]}
                onChange={(e) => handleTargetField(item.key, e.target.value)}
                className="w-full bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-bold tabular-nums text-sm"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Gemini API Key (only shown if managed Worker proxy is not configured) + Appearance */}
      <div className={`grid grid-cols-1 ${!isBillingApiConfigured ? 'lg:grid-cols-2' : ''} gap-5`}>
        {!isBillingApiConfigured && (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Key className="w-4 h-4 text-amber-500" />
              <span>Chave API Gemini (Opcional — BYOK)</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Usada apenas para o Scanner de Foto de Prato e para personalizar a Anamnese com Gemini 3.5 Flash. Armazenada somente no seu navegador.
            </p>
            <input
              type="password"
              placeholder="AIzaSy..."
              value={state.geminiApiKey}
              onChange={(e) => onUpdateGeminiKey(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
            />
          </section>
        )}

        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold">Aparência</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Alterne entre o modo escuro (estilo MacroFlow) e o modo claro.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {state.theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span>Mudar para Tema Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-sky-400" />
                <span>Mudar para Tema Escuro</span>
              </>
            )}
          </button>
        </section>
      </div>

      {/* Export / Import (DietaMacro + MacroFlow v1.5) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold">Backup & Portabilidade de Dados (JSON)</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Compatível com backups do <strong>DietaMacro</strong> e arquivos exportados do{' '}
            <strong>MacroFlow v1.5</strong> (<code>MacroFlow_Export_*.json</code>).
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar Backup JSON</span>
          </button>

          <label className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
            <Upload className="w-4 h-4 text-emerald-500" />
            <span>Importar JSON (DietaMacro ou MacroFlow)</span>
            <input type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
          </label>

          <button
            type="button"
            onClick={() => {
              if (!confirmReset) {
                setConfirmReset(true);
                setTimeout(() => setConfirmReset(false), 3500);
                return;
              }
              onResetAll();
              setConfirmReset(false);
            }}
            className={`ml-auto px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
              confirmReset
                ? 'bg-rose-600 text-white animate-pulse'
                : 'border border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            <span>{confirmReset ? 'Clique para confirmar reset' : 'Resetar Dados Locais'}</span>
          </button>
        </div>

        {importStatus && (
          <div
            role="status"
            className={`p-3 rounded-xl text-xs font-semibold ${
              importStatus.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}
          >
            {importStatus.msg}
          </div>
        )}
      </section>
    </div>
  );
};
