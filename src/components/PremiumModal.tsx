import React, { useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Crown,
  ExternalLink,
  Loader2,
  LogIn,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SubscriptionInfo } from '../types/dietamacro';
import { isBillingApiConfigured, startAsaasCheckout } from '../lib/billing';
import { ModalDialog } from './ModalDialog';

interface PremiumModalProps {
  open: boolean;
  user: User | null;
  subscription: SubscriptionInfo;
  featureContext?: string;
  onClose: () => void;
  onOpenAuth: () => void;
}

export const PremiumModal: React.FC<PremiumModalProps> = ({
  open,
  user,
  subscription,
  featureContext,
  onClose,
  onOpenAuth,
}) => {
  const [billingType, setBillingType] = useState<'PIX' | 'CREDIT_CARD' | 'UNDEFINED'>('PIX');
  const [name, setName] = useState(user?.displayName || '');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(
    subscription.status === 'pending' && subscription.invoiceUrl ? subscription.invoiceUrl : null
  );

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanCpf = cpfCnpj.replace(/\D/g, '');
    if (cleanCpf.length !== 11 && cleanCpf.length !== 14) {
      setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para emissão da cobrança Asaas.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const idToken = await user.getIdToken();
      const result = await startAsaasCheckout(idToken, {
        name: name.trim() || user.displayName || user.email || 'Cliente DietaMacro',
        cpfCnpj: cleanCpf,
        billingType,
      });
      setCheckoutUrl(result.invoiceUrl);
      window.open(result.invoiceUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível iniciar o pagamento.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy="premium-modal-title"
      maxWidthClass="max-w-lg"
    >
      {/* Header */}
      <div className="px-5 py-4 bg-gradient-to-r from-slate-900 to-emerald-950 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <h2 id="premium-modal-title" className="text-sm font-extrabold flex items-center gap-2">
              <span>DietaMacro Premium</span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300">
                R$ 19,90/mês
              </span>
            </h2>
            <p className="text-[11px] text-slate-300">
              {featureContext || 'Desbloqueie recursos de Inteligência Artificial sem limites'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4 overflow-y-auto">
        {/* Free vs Premium clarity */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-1.5">
            <div className="font-bold text-slate-500 uppercase text-[10px] tracking-wider">
              Sempre Grátis
            </div>
            <ul className="space-y-1 text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Anamnese & cálculo Mifflin-St Jeor</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Diário manual, metas & progresso</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>5.873 alimentos TBCA + Refeições</span>
              </li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
            <div className="font-bold text-emerald-700 dark:text-emerald-400 uppercase text-[10px] tracking-wider flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Incluso no Premium</span>
            </div>
            <ul className="space-y-1 text-slate-700 dark:text-slate-200 font-medium">
              <li className="flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Foto IA (Scanner de Prato)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Personalização do plano por IA</span>
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Sem chave API • Cancele quando quiser</span>
              </li>
            </ul>
          </div>
        </div>

        {!user ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center space-y-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Entre com sua conta Google ou E-mail para vincular sua assinatura Premium ao seu perfil.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Entrar / Criar Conta</span>
            </button>
          </div>
        ) : !isBillingApiConfigured ? (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Checkout Asaas pronto — falta apenas publicar o Worker</span>
            </div>
            <p className="leading-relaxed">
              Faça deploy da pasta <code>worker/</code> na Cloudflare Workers (grátis) e adicione{' '}
              <code>VITE_API_BASE_URL</code> no <code>.env.local</code> para ativar cobranças reais via Pix e Cartão.
            </p>
          </div>
        ) : checkoutUrl ? (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-3 text-xs">
            <div className="font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
              <span>Aguardando confirmação do pagamento no Asaas...</span>
            </div>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Assim que o Pix ou cartão for confirmado, o Premium é liberado automaticamente nesta tela em segundos.
            </p>
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center justify-center gap-2"
            >
              <span>Abrir Link de Pagamento Asaas</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        ) : (
          <form onSubmit={handleSubscribe} className="space-y-3.5">
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-bold">Forma de Pagamento (Asaas)</legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'PIX', label: 'Pix (Instantâneo)' },
                    { id: 'CREDIT_CARD', label: 'Cartão de Crédito' },
                    { id: 'UNDEFINED', label: 'Escolher depois' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBillingType(opt.id)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer ${
                      billingType === opt.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prem-name" className="block text-xs font-semibold mb-1">
                  Nome Completo *
                </label>
                <input
                  id="prem-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prem-cpf" className="block text-xs font-semibold mb-1">
                  CPF ou CNPJ *
                </label>
                <input
                  id="prem-cpf"
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="000.000.000-00"
                  value={cpfCnpj}
                  onChange={(e) => setCpfCnpj(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm tabular-nums"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Gerando cobrança segura no Asaas...</span>
                </>
              ) : (
                <>
                  <Crown className="w-4 h-4 text-amber-300" />
                  <span>Assinar Premium — R$ 19,90/mês</span>
                </>
              )}
            </button>

            <p className="text-[11px] text-center text-slate-400">
              Pagamento processado com segurança pelo Asaas. Sem fidelidade — cancele com 1 clique em Ajustes.
            </p>
          </form>
        )}
      </div>
    </ModalDialog>
  );
};
