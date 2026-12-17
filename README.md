# DietaMacro

Contador de calorias e macronutrientes **100% local-first e privado** inspirado no [MacroFlow](https://macroflowapp.com/), desenhado para a realidade e alimentação brasileira.

## Principais Recursos

- **Diário de Macros (Hoje):**
  - Seletor de datas (`YYYY-MM-DD`) e alternância rápida de **Goal Presets** (ex.: *Cutting Padrão*, *Sexta Social — Buffer Álcool*, *Domingo Social — Buffer Cerveja*).
  - Painel em tempo real com Calorias, Proteínas, Carboidratos, Gorduras, barra de divisão calórica (`%P / %C / %G`), **Água (ml)**, **Fibras**, **Sódio** e checklist de hábitos (*Creatina*, *Treino*, *Meta Água*).
  - **4 Refeições** (*Café da Manhã*, *Almoço*, *Lanche da Tarde*, *Jantar*) com ajuste inline de porções.
  - **Adição de Alimentos em 5 modos:** Refeições salvas, Recentes, **Tabela Brasileira (TACO/TBCA)** com medidas caseiras, busca online no **OpenFoodFacts Brasil** (nome ou código de barras EAN) e Alimento Personalizado (`4P + 4C + 9G`).
- **Scanner de Prato com IA (Foto → Ingredientes):**
  - Pipeline híbrido: detecta **Gemini Nano local** (`window.LanguageModel`) com fallback automático para **Gemini 2.5 Flash** (`responseSchema` JSON estruturado).
  - Campo aberto para ingredientes ocultos (*azeite, molhos*) + revisão itemizada 2D → 3D com ajuste proporcional de gramas.
  - A foto é processada em memória e descartada (apenas os macros em JSON são salvos).
- **Anamnese Nutricional em 4 Seções:**
  - Cálculo transparente via **Mifflin-St Jeor** (TMB, GET, déficit/superávit, auditoria `4P + 4C + 9G`, hidratação e guardrails clínicos para colesterol/hipertensão).
  - Gera o **Sistema de Montagem por Blocos**, Presets Sociais de fim de semana, 5 Regras de Ouro e Trocas Inteligentes de Lanches (offline instantâneo + aprimoramento opcional com Gemini IA).
- **Guia Rápido de Medidas Caseiras:**
  - Medidor portátil pela própria mão, Regra Visual de 3 Segundos no Prato Raso e tabela pesquisável *Gramas ↔ Medidas Caseiras*.
- **Progresso & Jejum Intermitente:**
  - Histórico de 7 dias, registro de peso e passos, e timer integrado de jejum intermitente (`14:10`, `16:8`, `18:6`, `20:4`).
- **Privacidade & Portabilidade:**
  - Sem login, sem anúncios, sem banco de dados pago.
  - Exportação e importação em JSON (compatível também com `MacroFlow_Export_*.json` v1.5).
  - Instalável como **PWA** no celular e pronto para deploy gratuito no **GitHub Pages** via `.github/workflows/deploy.yml`.

## Como Rodar Localmente

```bash
pnpm install
pnpm dev
```

## Build de Produção

```bash
pnpm build
pnpm preview
```

## Contas & Banco de Dados (Firebase Auth + Cloud Firestore)

O DietaMacro funciona **100% offline no modo convidado** por padrão. Para ativar login (Google + E-mail/Senha) e sincronização automática entre dispositivos:

1. Crie um projeto no [Firebase Console](https://console.firebase.google.com/) (plano gratuito Spark).
2. Ative **Authentication** → Provedores **Google** e **E-mail/senha**.
3. Ative **Cloud Firestore** (modo produção).
4. Copie `.env.example` para `.env.local` e preencha as variáveis `VITE_FIREBASE_*` do seu Web App.
5. Faça deploy das regras de segurança incluídas em `firestore.rules`:
   ```bash
   npx -y firebase-tools@latest deploy --only firestore:rules
   ```
6. Ao entrar pela primeira vez, todos os dados locais do modo convidado são migrados automaticamente para `/users/{uid}` no Firestore.

## Licença

Este projeto está licenciado sob a [Licença Apache 2.0](LICENSE).

