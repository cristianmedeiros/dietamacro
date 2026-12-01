# DietaMacro API Worker (Asaas + Firestore + Gemini IA)

Backend gratuito em **Cloudflare Workers** (100.000 requisições/dia grátis) para:
- Criar assinaturas mensais de **R$ 19,90/mês** no **Asaas** (Pix, Cartão de Crédito ou Boleto).
- Receber webhooks do Asaas e ativar/cancelar `/users/{uid}/billing/subscription` no Cloud Firestore.
- Servir o proxy do **Gemini 2.5 Flash** para usuários Premium (mantendo sua `GEMINI_API_KEY` 100% secreta).

## Passo a passo para publicar (~5 minutos)

1. **Instale as dependências e faça login na Cloudflare:**
   ```bash
   cd worker
   pnpm install
   npx wrangler login
   ```

2. **Configure os 4 segredos no Worker:**
   ```bash
   npx wrangler secret put ASAAS_API_KEY
   npx wrangler secret put ASAAS_WEBHOOK_TOKEN
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
   ```
   - `ASAAS_API_KEY`: pegue em **Asaas → Configurações → Integrações → Chaves de API** (comece pelo Sandbox para testar sem cobrar de verdade!).
   - `ASAAS_WEBHOOK_TOKEN`: invente um segredo forte (ex.: `openssl rand -hex 24`) e cole o mesmo valor no painel do Asaas.
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: baixe em **Firebase Console → Configurações do projeto → Contas de serviço → Gerar nova chave privada** e cole o JSON inteiro.

3. **Publique o Worker:**
   ```bash
   npx wrangler deploy
   ```
   Você receberá uma URL como `https://dietamacro-api.<seu-subdominio>.workers.dev`.

4. **Cadastre o Webhook no painel do Asaas:**
   - URL: `https://dietamacro-api.<seu-subdominio>.workers.dev/api/webhook/asaas`
   - Token de autenticação (`asaas-access-token`): o mesmo `ASAAS_WEBHOOK_TOKEN` configurado no passo 2.
   - Eventos: `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`.

5. **Conecte no Frontend do DietaMacro:**
   - Adicione `VITE_API_BASE_URL=https://dietamacro-api.<seu-subdominio>.workers.dev` no `.env.local` da raiz do projeto.
   - Faça o rebuild e deploy no Firebase Hosting:
     ```bash
     pnpm build && npx -y firebase-tools@latest deploy --only hosting
     ```

6. **Quando for para Produção (cobranças reais):**
   - Troque `ASAAS_BASE_URL` em `worker/wrangler.toml` para `"https://api.asaas.com/v3"`, atualize `ASAAS_API_KEY` com a chave de produção e rode `npx wrangler deploy`.
