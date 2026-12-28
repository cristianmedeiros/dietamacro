/**
 * DietaMacro Billing (Asaas R$ 19,90/mês) + Premium AI Proxy (Gemini 3.5 Flash)
 * Runs on Cloudflare Workers (Free Tier: 100,000 requests/day).
 *
 * Required Wrangler Secrets (set via `npx wrangler secret put <NAME>`):
 *   - ASAAS_API_KEY
 *   - ASAAS_WEBHOOK_TOKEN
 *   - FIREBASE_SERVICE_ACCOUNT_JSON   (JSON string from Firebase Console -> Service Accounts)
 *   - GEMINI_API_KEY
 */

interface Env {
  FIREBASE_PROJECT_ID: string;
  ASAAS_BASE_URL: string;
  ALLOWED_ORIGINS: string;
  PREMIUM_PRICE_BRL: string;
  FREE_BETA_UNLOCK_PREMIUM?: string;
  ASAAS_API_KEY: string;
  ASAAS_WEBHOOK_TOKEN: string;
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  GEMINI_API_KEY: string;
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function jsonResponse(data: unknown, status: number, req: Request, env: Env): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(req, env),
    },
  });
}

async function readGeminiErrorDetail(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    const msg = parsed?.error?.message || raw.slice(0, 200);
    return `Gemini HTTP ${res.status}${msg ? `: ${msg}` : ''}`;
  } catch {
    return `Gemini HTTP ${res.status}`;
  }
}

// --- Base64URL helpers ---
function b64UrlToUint8(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4);
  const b64 = (b64url + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function uint8ToB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function strToB64Url(str: string): string {
  return uint8ToB64Url(new TextEncoder().encode(str));
}

// --- Verify Firebase Auth ID Token via Google JWKS ---
async function verifyFirebaseIdToken(
  authHeader: string | null,
  projectId: string
): Promise<{ uid: string; email?: string; name?: string }> {
  if (!authHeader?.startsWith('Bearer ')) {
    throw new Error('Token de autenticação ausente.');
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('JWT inválido.');

  const header = JSON.parse(new TextDecoder().decode(b64UrlToUint8(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64UrlToUint8(parts[1])));

  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) throw new Error('Token audience inválido.');
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer inválido.');
  }
  if (!payload.sub || payload.exp < now) throw new Error('Sessão expirada.');

  const jwksRes = await fetch(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
  );
  const { keys } = (await jwksRes.json()) as { keys: (JsonWebKey & { kid: string })[] };
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Chave pública Firebase não encontrada.');

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    b64UrlToUint8(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new Error('Assinatura do token inválida.');

  return { uid: payload.sub, email: payload.email, name: payload.name };
}

// --- Google OAuth2 Access Token from Service Account (for Firestore REST API) ---
async function getGoogleAccessToken(env: Env): Promise<string> {
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as {
    client_email: string;
    private_key: string;
  };

  const now = Math.floor(Date.now() / 1000);
  const header = strToB64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = strToB64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const keyDer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    keyDer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const sig = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      privateKey,
      new TextEncoder().encode(`${header}.${claim}`)
    )
  );
  const assertion = `${header}.${claim}.${uint8ToB64Url(sig)}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${assertion}`,
  });
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) throw new Error('Falha ao obter token Google OAuth2.');
  return tokenJson.access_token;
}

// --- Firestore REST helpers for /users/{uid}/billing/subscription ---
async function readSubscriptionDoc(
  uid: string,
  env: Env
): Promise<Record<string, string | number> | null> {
  const accessToken = await getGoogleAccessToken(env);
  const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${uid}/billing/subscription`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Firestore read error ${res.status}`);
  const doc = (await res.json()) as {
    fields?: Record<string, { stringValue?: string; doubleValue?: number; integerValue?: string }>;
  };
  if (!doc.fields) return null;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    if (v.stringValue !== undefined) out[k] = v.stringValue;
    else if (v.doubleValue !== undefined) out[k] = v.doubleValue;
    else if (v.integerValue !== undefined) out[k] = Number(v.integerValue);
  }
  return out;
}

async function writeSubscriptionDoc(
  uid: string,
  data: Record<string, string | number | undefined>,
  env: Env
): Promise<void> {
  const accessToken = await getGoogleAccessToken(env);
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    if (typeof v === 'number') fields[k] = { doubleValue: v };
    else fields[k] = { stringValue: String(v) };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${uid}/billing/subscription`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore write error ${res.status}: ${errText.slice(0, 120)}`);
  }
}

// --- Asaas API helper ---
async function asaasFetch(path: string, env: Env, init?: RequestInit) {
  const res = await fetch(`${env.ASAAS_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      access_token: env.ASAAS_API_KEY,
      ...(init?.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (json as { errors?: { description?: string }[] })?.errors?.[0]?.description ||
      `Asaas HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json as Record<string, unknown>;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function recordAiUsage(
  uid: string | null,
  feature: 'scan_meal' | 'enhance_plan' | 'daily_brief' | 'command' | 'weekly_review',
  env: Env
): Promise<void> {
  const now = new Date().toISOString();
  console.log(
    JSON.stringify({
      event: 'ai_usage',
      feature,
      uid: uid || 'guest',
      timestamp: now,
    })
  );
  if (!uid) return;
  try {
    const accessToken = await getGoogleAccessToken(env);
    const url = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${uid}/billing/usage`;
    const getRes = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    let scanMealCount = 0;
    let enhancePlanCount = 0;
    if (getRes.ok) {
      const doc = (await getRes.json()) as {
        fields?: Record<string, { integerValue?: string; doubleValue?: number }>;
      };
      scanMealCount = Number(
        doc.fields?.scanMealCount?.integerValue ?? doc.fields?.scanMealCount?.doubleValue ?? 0
      );
      enhancePlanCount = Number(
        doc.fields?.enhancePlanCount?.integerValue ?? doc.fields?.enhancePlanCount?.doubleValue ?? 0
      );
    }
    if (feature === 'scan_meal') scanMealCount += 1;
    if (feature === 'enhance_plan') enhancePlanCount += 1;

    await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fields: {
          scanMealCount: { integerValue: String(scanMealCount) },
          enhancePlanCount: { integerValue: String(enhancePlanCount) },
          lastFeature: { stringValue: feature },
          lastUsedAt: { stringValue: now },
        },
      }),
    });
  } catch (err) {
    console.warn('Usage log write failed:', err);
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    }

    const url = new URL(req.url);

    try {
      // 1. Health check
      if (url.pathname === '/api/health') {
        return jsonResponse({ ok: true, service: 'dietamacro-api' }, 200, req, env);
      }

      // 2. Create Asaas R$ 19,90/mês Subscription Checkout
      if (url.pathname === '/api/checkout' && req.method === 'POST') {
        const user = await verifyFirebaseIdToken(
          req.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID
        );
        const body = (await req.json()) as {
          name?: string;
          cpfCnpj?: string;
          billingType?: 'PIX' | 'CREDIT_CARD' | 'UNDEFINED';
        };

        const cpfCnpj = (body.cpfCnpj || '').replace(/\D/g, '');
        if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) {
          return jsonResponse({ error: 'CPF ou CNPJ inválido.' }, 400, req, env);
        }

        // Create or find Asaas customer
        const customer = await asaasFetch('/customers', env, {
          method: 'POST',
          body: JSON.stringify({
            name: body.name || user.name || user.email || 'Cliente DietaMacro',
            email: user.email,
            cpfCnpj,
            externalReference: user.uid,
          }),
        });

        const price = Number(env.PREMIUM_PRICE_BRL) || 19.9;
        const billingType = body.billingType || 'PIX';

        const subscription = await asaasFetch('/subscriptions', env, {
          method: 'POST',
          body: JSON.stringify({
            customer: customer.id,
            billingType,
            value: price,
            nextDueDate: getTodayIsoDate(),
            cycle: 'MONTHLY',
            description: 'DietaMacro Premium — Assinatura Mensal',
            externalReference: user.uid,
          }),
        });

        // Fetch first payment to get hosted invoiceUrl (Pix QR + Card + Boleto)
        const payments = (await asaasFetch(
          `/subscriptions/${subscription.id}/payments?limit=1`,
          env
        )) as { data?: { invoiceUrl?: string; dueDate?: string }[] };

        const firstPayment = payments.data?.[0];
        const invoiceUrl = firstPayment?.invoiceUrl || '';

        await writeSubscriptionDoc(
          user.uid,
          {
            status: 'pending',
            plan: 'premium_monthly',
            priceBrl: price,
            provider: 'asaas',
            billingType,
            asaasCustomerId: String(customer.id),
            asaasSubscriptionId: String(subscription.id),
            nextDueDate: firstPayment?.dueDate || getTodayIsoDate(),
            invoiceUrl,
            updatedAt: new Date().toISOString(),
          },
          env
        );

        return jsonResponse(
          { invoiceUrl, subscriptionId: subscription.id },
          200,
          req,
          env
        );
      }

      // 3. Asaas Webhook (Payment Confirmed / Overdue / Canceled)
      if (url.pathname === '/api/webhook/asaas' && req.method === 'POST') {
        const token = req.headers.get('asaas-access-token');
        if (!env.ASAAS_WEBHOOK_TOKEN || token !== env.ASAAS_WEBHOOK_TOKEN) {
          return jsonResponse({ error: 'Unauthorized webhook' }, 401, req, env);
        }

        const payload = (await req.json()) as {
          event?: string;
          payment?: {
            externalReference?: string;
            subscription?: string;
            invoiceUrl?: string;
            dueDate?: string;
            billingType?: string;
            value?: number;
          };
          subscription?: {
            id?: string;
            externalReference?: string;
          };
        };

        const event = payload.event || '';
        const uid =
          payload.payment?.externalReference || payload.subscription?.externalReference;

        if (!uid) {
          return jsonResponse({ ok: true, ignored: 'No externalReference uid' }, 200, req, env);
        }

        let nextStatus: string | null = null;
        if (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED') {
          nextStatus = 'active';
        } else if (event === 'PAYMENT_OVERDUE') {
          nextStatus = 'overdue';
        } else if (
          event === 'SUBSCRIPTION_DELETED' ||
          event === 'SUBSCRIPTION_INACTIVATED' ||
          event === 'PAYMENT_REFUNDED'
        ) {
          nextStatus = 'canceled';
        }

        if (nextStatus) {
          const existing = (await readSubscriptionDoc(uid, env)) || {};
          await writeSubscriptionDoc(
            uid,
            {
              ...existing,
              status: nextStatus,
              plan: nextStatus === 'canceled' ? 'free' : 'premium_monthly',
              priceBrl: Number(payload.payment?.value || existing.priceBrl || 19.9),
              provider: 'asaas',
              asaasSubscriptionId:
                payload.payment?.subscription ||
                payload.subscription?.id ||
                String(existing.asaasSubscriptionId || ''),
              invoiceUrl: payload.payment?.invoiceUrl || String(existing.invoiceUrl || ''),
              nextDueDate: payload.payment?.dueDate || String(existing.nextDueDate || ''),
              updatedAt: new Date().toISOString(),
            },
            env
          );
        }

        return jsonResponse({ ok: true, event, status: nextStatus }, 200, req, env);
      }

      // 4. Cancel Asaas Subscription
      if (url.pathname === '/api/subscription/cancel' && req.method === 'POST') {
        const user = await verifyFirebaseIdToken(
          req.headers.get('Authorization'),
          env.FIREBASE_PROJECT_ID
        );
        const existing = await readSubscriptionDoc(user.uid, env);
        const subId = existing?.asaasSubscriptionId;
        if (!subId) {
          return jsonResponse({ error: 'Nenhuma assinatura ativa encontrada.' }, 404, req, env);
        }

        await asaasFetch(`/subscriptions/${subId}`, env, { method: 'DELETE' });
        await writeSubscriptionDoc(
          user.uid,
          {
            ...existing,
            status: 'canceled',
            plan: 'free',
            updatedAt: new Date().toISOString(),
          },
          env
        );

        return jsonResponse({ ok: true }, 200, req, env);
      }

      // 5. AI Proxy: Meal Photo Scanner (Gemini 3.5 Flash — hides GEMINI_API_KEY from browser)
      if (url.pathname === '/api/ai/scan-meal' && req.method === 'POST') {
        const freeBeta = env.FREE_BETA_UNLOCK_PREMIUM === 'true';
        let uid: string | null = null;

        if (freeBeta) {
          try {
            const u = await verifyFirebaseIdToken(
              req.headers.get('Authorization'),
              env.FIREBASE_PROJECT_ID
            );
            uid = u.uid;
          } catch {
            uid = null;
          }
        } else {
          const user = await verifyFirebaseIdToken(
            req.headers.get('Authorization'),
            env.FIREBASE_PROJECT_ID
          );
          uid = user.uid;
          const sub = await readSubscriptionDoc(user.uid, env);
          if (sub?.status !== 'active') {
            return jsonResponse(
              { error: 'Assinatura DietaMacro Premium necessária para usar Foto IA.' },
              403,
              req,
              env
            );
          }
        }

        const body = (await req.json()) as {
          imageBase64: string;
          imageMimeType: string;
          missingContext?: string;
        };

        const responseSchema = {
          type: 'OBJECT',
          properties: {
            ingredients: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  estimatedGrams: { type: 'NUMBER' },
                  calories: { type: 'NUMBER' },
                  protein: { type: 'NUMBER' },
                  carbs: { type: 'NUMBER' },
                  fat: { type: 'NUMBER' },
                  confidenceNotes: { type: 'STRING' },
                },
                required: ['name', 'estimatedGrams', 'calories', 'protein', 'carbs', 'fat'],
              },
            },
            mealSummaryNote: { type: 'STRING' },
          },
          required: ['ingredients'],
        };

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: {
                parts: [
                  {
                    text: 'Você é um nutricionista brasileiro especialista em Tabela TBCA/TACO. Quebre a foto em ingredientes em português do Brasil com peso pronto em gramas e macros realistas.',
                  },
                ],
              },
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Identifique os alimentos e estime gramas e macros. ${
                        body.missingContext ? `Contexto do usuário: "${body.missingContext}"` : ''
                      }`,
                    },
                    {
                      inlineData: {
                        mimeType: body.imageMimeType || 'image/jpeg',
                        data: body.imageBase64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const detail = await readGeminiErrorDetail(geminiRes);
          console.error('Gemini error:', detail);
          return jsonResponse({ error: detail }, 502, req, env);
        }
        const result = (await geminiRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return jsonResponse({ error: 'Resposta vazia da IA.' }, 502, req, env);
        }

        ctx.waitUntil(recordAiUsage(uid, 'scan_meal', env));
        return jsonResponse(JSON.parse(rawText), 200, req, env);
      }

      // 6. AI Proxy: Anamnese Plan Personalization (Gemini 3.5 Flash)
      if (url.pathname === '/api/ai/enhance-plan' && req.method === 'POST') {
        const freeBeta = env.FREE_BETA_UNLOCK_PREMIUM === 'true';
        let uid: string | null = null;

        if (freeBeta) {
          try {
            const u = await verifyFirebaseIdToken(
              req.headers.get('Authorization'),
              env.FIREBASE_PROJECT_ID
            );
            uid = u.uid;
          } catch {
            uid = null;
          }
        } else {
          const user = await verifyFirebaseIdToken(
            req.headers.get('Authorization'),
            env.FIREBASE_PROJECT_ID
          );
          uid = user.uid;
          const sub = await readSubscriptionDoc(user.uid, env);
          if (sub?.status !== 'active') {
            return jsonResponse(
              { error: 'Assinatura DietaMacro Premium necessária.' },
              403,
              req,
              env
            );
          }
        }

        const body = (await req.json()) as { prompt?: string };
        if (!body.prompt) {
          return jsonResponse({ error: 'Prompt ausente.' }, 400, req, env);
        }

        const responseSchema = {
          type: 'OBJECT',
          properties: {
            clinicalSummary: { type: 'STRING' },
            goldenRules: { type: 'ARRAY', items: { type: 'STRING' } },
            snackSwaps: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  description: { type: 'STRING' },
                  macros: { type: 'STRING' },
                },
                required: ['title', 'description', 'macros'],
              },
            },
          },
          required: ['clinicalSummary', 'goldenRules', 'snackSwaps'],
        };

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: body.prompt }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const detail = await readGeminiErrorDetail(geminiRes);
          console.error('Gemini error:', detail);
          return jsonResponse({ error: detail }, 502, req, env);
        }
        const result = (await geminiRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return jsonResponse({ error: 'Resposta vazia da IA.' }, 502, req, env);
        }

        ctx.waitUntil(recordAiUsage(uid, 'enhance_plan', env));
        return jsonResponse(JSON.parse(rawText), 200, req, env);
      }

      // 7. AI Proxy: Daily Physiology Brief (Gemini 3.5 Flash — calm, objective, data-driven PT-BR coach)
      if (url.pathname === '/api/ai/daily-brief' && req.method === 'POST') {
        const freeBeta = env.FREE_BETA_UNLOCK_PREMIUM === 'true';
        let uid: string | null = null;

        if (freeBeta) {
          try {
            const u = await verifyFirebaseIdToken(
              req.headers.get('Authorization'),
              env.FIREBASE_PROJECT_ID
            );
            uid = u.uid;
          } catch {
            uid = null;
          }
        } else {
          const user = await verifyFirebaseIdToken(
            req.headers.get('Authorization'),
            env.FIREBASE_PROJECT_ID
          );
          uid = user.uid;
          const sub = await readSubscriptionDoc(user.uid, env);
          if (sub?.status !== 'active') {
            return jsonResponse(
              { error: 'Assinatura DietaMacro Premium necessária para o Copiloto IA.' },
              403,
              req,
              env
            );
          }
        }

        const body = (await req.json()) as {
          context?: Record<string, unknown>;
        };
        if (!body.context) {
          return jsonResponse({ error: 'Contexto fisiológico ausente.' }, 400, req, env);
        }

        const responseSchema = {
          type: 'OBJECT',
          properties: {
            headline: { type: 'STRING' },
            summary: { type: 'STRING' },
            nextAction: { type: 'STRING' },
            signals: {
              type: 'ARRAY',
              items: { type: 'STRING' },
            },
          },
          required: ['headline', 'summary', 'nextAction', 'signals'],
        };

        const systemText = [
          'Você é o copiloto nutricional e fisiológico do DietaMacro em português do Brasil.',
          'Tom obrigatório: calmo, objetivo, direto e orientado a dados. Zero culpa, zero bronca, zero frases motivacionais clichês.',
          'Regra absoluta de precisão: NUNCA invente ou recalcule números; use exatamente as métricas determinísticas fornecidas no JSON (calorias, proteína, EWMA, BF%, sono, HRV, FC repouso, treinos).',
          'Saída concisa:',
          '- headline: 1 frase curta (máx. 110 caracteres) resumindo o estado do dia.',
          '- summary: 1 a 2 frases cruzando sono/recuperação, tendência de peso/composição e treino/meta.',
          '- nextAction: 1 ação concreta, realista e imediata para as próximas horas (comida brasileira real quando sugerir algo).',
          '- signals: lista de 2 a 4 etiquetas curtas (ex: "Sono 6h20", "Tendência -0,4 kg/sem", "Treino 50 min").',
        ].join('\n');

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: systemText }],
              },
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `Gere o briefing diário com base neste contexto fisiológico e alimentar já calculado:\n${JSON.stringify(
                        body.context
                      )}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema,
                temperature: 0.3,
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const detail = await readGeminiErrorDetail(geminiRes);
          console.error('Gemini error:', detail);
          return jsonResponse({ error: detail }, 502, req, env);
        }
        const result = (await geminiRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return jsonResponse({ error: 'Resposta vazia da IA.' }, 502, req, env);
        }

        ctx.waitUntil(recordAiUsage(uid, 'daily_brief', env));
        return jsonResponse(JSON.parse(rawText), 200, req, env);
      }

      // 8. AI Proxy: Unified Multimodal Command Bar (Voice / Text / Photo -> log_meal | ask_coach | adjust_day)
      if (url.pathname === '/api/ai/command' && req.method === 'POST') {
        const freeBeta = env.FREE_BETA_UNLOCK_PREMIUM === 'true';
        let uid: string | null = null;

        if (freeBeta) {
          try {
            const u = await verifyFirebaseIdToken(
              req.headers.get('Authorization'),
              env.FIREBASE_PROJECT_ID
            );
            uid = u.uid;
          } catch {
            uid = null;
          }
        } else {
          const user = await verifyFirebaseIdToken(
            req.headers.get('Authorization'),
            env.FIREBASE_PROJECT_ID
          );
          uid = user.uid;
          const sub = await readSubscriptionDoc(user.uid, env);
          if (sub?.status !== 'active') {
            return jsonResponse(
              { error: 'Assinatura DietaMacro Premium necessária para o Copiloto IA.' },
              403,
              req,
              env
            );
          }
        }

        const body = (await req.json()) as {
          text?: string;
          audioBase64?: string;
          audioMimeType?: string;
          imageBase64?: string;
          imageMimeType?: string;
          context?: Record<string, unknown>;
          memory?: Record<string, unknown>;
          currentHour?: number;
        };

        if (!body.text && !body.audioBase64 && !body.imageBase64) {
          return jsonResponse({ error: 'Envie texto, áudio ou foto.' }, 400, req, env);
        }

        const responseSchema = {
          type: 'OBJECT',
          properties: {
            intent: { type: 'STRING', enum: ['log_meal', 'ask_coach', 'adjust_day'] },
            transcript: { type: 'STRING' },
            confidence: { type: 'STRING', enum: ['high', 'medium', 'low'] },
            confidenceReason: { type: 'STRING' },
            mealSection: { type: 'STRING', enum: ['breakfast', 'lunch', 'snack', 'dinner'] },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  name: { type: 'STRING' },
                  grams: { type: 'NUMBER' },
                  kcal: { type: 'NUMBER' },
                  p: { type: 'NUMBER' },
                  c: { type: 'NUMBER' },
                  f: { type: 'NUMBER' },
                  fiber: { type: 'NUMBER' },
                  sodium: { type: 'NUMBER' },
                  matchedUsualLabel: { type: 'STRING' },
                },
                required: ['name', 'grams', 'kcal', 'p', 'c', 'f'],
              },
            },
            reply: { type: 'STRING' },
            suggestions: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  description: { type: 'STRING' },
                  kcal: { type: 'NUMBER' },
                  proteinG: { type: 'NUMBER' },
                  carbsG: { type: 'NUMBER' },
                  fatG: { type: 'NUMBER' },
                },
                required: ['title', 'description', 'kcal', 'proteinG', 'carbsG', 'fatG'],
              },
            },
            dayAdjustment: {
              type: 'OBJECT',
              properties: {
                deltaKcal: { type: 'NUMBER' },
                note: { type: 'STRING' },
              },
              required: ['deltaKcal', 'note'],
            },
            memoryCandidate: {
              type: 'OBJECT',
              properties: {
                kind: { type: 'STRING', enum: ['preference', 'pattern'] },
                text: { type: 'STRING' },
              },
              required: ['kind', 'text'],
            },
          },
          required: ['intent', 'transcript', 'confidence', 'mealSection', 'reply'],
        };

        const systemText = [
          'Você é o copiloto nutricional brasileiro do DietaMacro (PT-BR).',
          'Tom obrigatório: calmo, objetivo, direto e orientado a dados. Zero culpa, zero exagero.',
          'Classifique a intenção em:',
          '1) "log_meal": o usuário descreveu o que comeu/bebeu (por áudio, texto ou foto). Quebre em alimentos brasileiros com gramas realistas e macros TBCA/TACO. Se mencionar algo da Memória Pessoal ("meu café de sempre"), use exatamente os itens e porções de usualMeals.',
          '2) "ask_coach": o usuário pediu sugestão ("o que comer agora?", "estou num rodízio") ou tirou dúvida sobre macros/treino/peso. Responda de forma curta e objetiva e preencha "suggestions" com 2 a 3 opções reais brasileiras que caibam nas calorias e proteína restantes do JSON de contexto.',
          '3) "adjust_day": o usuário avisou uma mudança no dia ("vou jantar fora hoje", "não vou treinar", "dia social"). Proponha "dayAdjustment" realista (ex: +250 kcal ou -150 kcal e uma nota curta).',
          'Regra de confiança ("confidence"):',
          '- "high": quantidades/unidades explícitas (ex: "2 ovos, 1 banana, 150g frango") ou match direto com usualMeals.',
          '- "medium" ou "low": porções vagas, prato misto de restaurante ou restaurante por quilo sem peso.',
          'Regra de mealSection: infira pelo que o usuário disse ou pela hora atual (breakfast < 11h, lunch 11-14h, snack 15-18h, dinner >= 19h).',
          'Sempre preencha "transcript" com o texto fiel do áudio (ou o texto digitado).',
          'Só preencha "memoryCandidate" se o usuário revelar uma preferência ou rotina recorrente nova.',
        ].join('\n');

        const userParts: Record<string, unknown>[] = [
          {
            text: [
              `Hora local atual: ${body.currentHour ?? 12}h`,
              body.context ? `Contexto fisiológico e macros do dia:\n${JSON.stringify(body.context)}` : '',
              body.memory ? `Memória pessoal do usuário:\n${JSON.stringify(body.memory)}` : '',
              body.text ? `Mensagem do usuário: "${body.text}"` : 'Analise o áudio/imagem anexado.',
            ]
              .filter(Boolean)
              .join('\n\n'),
          },
        ];

        if (body.audioBase64) {
          userParts.push({
            inlineData: {
              mimeType: body.audioMimeType || 'audio/webm',
              data: body.audioBase64,
            },
          });
        }
        if (body.imageBase64) {
          userParts.push({
            inlineData: {
              mimeType: body.imageMimeType || 'image/jpeg',
              data: body.imageBase64,
            },
          });
        }

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemText }] },
              contents: [{ role: 'user', parts: userParts }],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema,
                temperature: 0.25,
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const detail = await readGeminiErrorDetail(geminiRes);
          console.error('Gemini error:', detail);
          return jsonResponse({ error: detail }, 502, req, env);
        }
        const result = (await geminiRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return jsonResponse({ error: 'Resposta vazia da IA.' }, 502, req, env);
        }

        ctx.waitUntil(recordAiUsage(uid, 'command', env));
        return jsonResponse(JSON.parse(rawText), 200, req, env);
      }

      // 9. AI Proxy: Weekly Adaptive Check-in Narrative (Gemini 3.5 Flash)
      if (url.pathname === '/api/ai/weekly-review' && req.method === 'POST') {
        const freeBeta = env.FREE_BETA_UNLOCK_PREMIUM === 'true';
        let uid: string | null = null;

        if (freeBeta) {
          try {
            const u = await verifyFirebaseIdToken(
              req.headers.get('Authorization'),
              env.FIREBASE_PROJECT_ID
            );
            uid = u.uid;
          } catch {
            uid = null;
          }
        } else {
          const user = await verifyFirebaseIdToken(
            req.headers.get('Authorization'),
            env.FIREBASE_PROJECT_ID
          );
          uid = user.uid;
          const sub = await readSubscriptionDoc(user.uid, env);
          if (sub?.status !== 'active') {
            return jsonResponse(
              { error: 'Assinatura DietaMacro Premium necessária.' },
              403,
              req,
              env
            );
          }
        }

        const body = (await req.json()) as {
          proposal?: Record<string, unknown>;
          memory?: Record<string, unknown>;
        };
        if (!body.proposal) {
          return jsonResponse({ error: 'Dados da revisão semanal ausentes.' }, 400, req, env);
        }

        const responseSchema = {
          type: 'OBJECT',
          properties: {
            summary: { type: 'STRING' },
            whyItMoved: { type: 'STRING' },
            nextWeekFocus: { type: 'STRING' },
            coachMemoryNote: { type: 'STRING' },
          },
          required: ['summary', 'whyItMoved', 'nextWeekFocus', 'coachMemoryNote'],
        };

        const systemText = [
          'Você é o nutricionista e fisiologista do DietaMacro fazendo a revisão semanal de domingo em PT-BR.',
          'Tom obrigatório: calmo, objetivo, direto e orientado a dados. Zero culpa, zero exagero motivacional.',
          'NUNCA altere os números determinísticos da proposta (calorias atuais/propostas, EWMA, BF%, sono, treinos, TDEE). Apenas explique claramente o que aconteceu e o porquê.',
          '- summary: 1 a 2 frases resumindo a semana e a proposta de ajuste.',
          '- whyItMoved: 1 a 2 frases cruzando peso/composição, adesão, treinos e sono.',
          '- nextWeekFocus: 1 foco prático e específico para os próximos 7 dias.',
          '- coachMemoryNote: 1 linha curta (máx 140 chars) para salvar no histórico de memória.',
        ].join('\n');

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemText }] },
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: [
                        `Proposta determinística da semana:\n${JSON.stringify(body.proposal)}`,
                        body.memory ? `Memória pessoal:\n${JSON.stringify(body.memory)}` : '',
                      ]
                        .filter(Boolean)
                        .join('\n\n'),
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema,
                temperature: 0.3,
              },
            }),
          }
        );

        if (!geminiRes.ok) {
          const detail = await readGeminiErrorDetail(geminiRes);
          console.error('Gemini error:', detail);
          return jsonResponse({ error: detail }, 502, req, env);
        }
        const result = (await geminiRes.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          return jsonResponse({ error: 'Resposta vazia da IA.' }, 502, req, env);
        }

        ctx.waitUntil(recordAiUsage(uid, 'weekly_review', env));
        return jsonResponse(JSON.parse(rawText), 200, req, env);
      }

      return jsonResponse({ error: 'Not found' }, 404, req, env);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Erro interno.' },
        500,
        req,
        env
      );
    }
  },
};
