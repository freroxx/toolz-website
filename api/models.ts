import type { VercelRequest, VercelResponse } from '@vercel/node';

/**
 * ============================================================================
 * Toolz AI Model Catalog — `GET /api/models`
 * ============================================================================
 *
 * WHAT THIS IS
 * -----------
 * The single source of truth for every AI provider the Toolz Android app
 * knows about: provider list, model lists, recommended + fallback models,
 * retired-model replacements, vision/file support, API endpoints, key
 * formats, setup tutorials and descriptions.
 *
 * The app fetches this on launch (cached 24h on-device) and falls back to
 * its bundled snapshot when offline — so this file, not an app release,
 * is what you edit when providers change their lineups.
 *
 * HOW TO UPDATE IT (maintainer cookbook)
 * --------------------------------------
 *  1. RETIRED MODEL (provider 404s a model ID, e.g. Groq kills `foo-1`):
 *       - Remove `foo-1` from that provider's `models` array.
 *       - Add `"foo-1": "<live-replacement-id>"` to `retiredModels`.
 *         The app auto-migrates any stored user selection to the
 *         replacement on next launch — no user action needed.
 *       - If it was the `recommendedModel` or in `fallbackModels`,
 *         point those at a live model too.
 *       - The replacement must itself be in that provider's `models`
 *         (and a FREE model should be replaced by another FREE model, so
 *         nobody gets silently moved onto a paid one).
 *  2. NEW MODEL: append its ID to `models` (order = display order;
 *     put free/fast defaults FIRST). Add to `freeModels` if $0.
 *     Add a vision substring to `visionSubstrings` if it takes images.
 *  3. NEW PROVIDER: copy a whole provider block, fill every field.
 *     `id` must be lowercase slug; `displayName` is what the app shows.
 *  4. THEN: bump `CATALOG_VERSION` by 1 and set `UPDATED_AT` to today.
 *     The app only accepts payloads with `version >=` its cached one,
 *     so forgetting the bump = users never see your edit.
 *  5. `git push` — Vercel redeploys, CDN cache (1h) expires, done.
 *
 * FIELD REFERENCE
 * ---------------
 *  id                Lowercase slug, stable forever (app stores provider
 *                    display names; `canonicalProvider` maps old strings).
 *  displayName       Exact name shown in the app UI.
 *  chatCompletionUrl OpenAI-compatible `/chat/completions` endpoint.
 *                    `null` for native-SDK providers (Gemini, Claude).
 *  modelsUrl         Live `/models` listing endpoint, or `null` if the
 *                    provider has none (app then trusts this catalog).
 *  openAiCompatible  True when `chatCompletionUrl` speaks the OpenAI
 *                    chat schema (drives the app's request builder).
 *  recommendedModel  Default for new users + post-404 recovery target.
 *  fallbackModels    Tried in order when the selected model 404s/429s
 *                    (max 4 attempts total, then a friendly error).
 *  models            Full picker list, display order. Free/fast first.
 *  freeModels        Subset of `models` costing $0 (FREE badge in UI).
 *                    Rule of thumb: `:free`/`-free` suffix, Big Pickle,
 *                    Groq dev tier, Gemini free-tier Flash/Flash-Lite.
 *  retiredModels     `{ deadId: liveReplacement }`. Applied to stored
 *                    user selections AND to in-flight 404 recovery.
 *  visionSubstrings  Case-insensitive substrings; a model supports image
 *                    input if its ID contains ANY of these. Provider-wide
 *                    support (Claude) = `[""]` (matches all).
 *                    The app ALSO always accepts `vision`/`vl` substrings.
 *  supportsFiles     Whether document attachments are accepted at all.
 *  filesSubstrings   `null` = `supportsFiles` applies to every model.
 *                    Otherwise a model accepts files only if its ID contains
 *                    ANY of these (case-insensitive). E.g. OpenRouter/ChatGPT
 *                    gate files per model family while Zen/Go accept all.
 *  keyPlaceholder    Shown greyed-out in the key field.
 *  keyUrl            "Get key" link (where to create the API key).
 *  keyPrefix         Required key prefix, or `null` = any key ≥8 chars
 *                    (OpenCode keys have no stable prefix).
 *  description       One-liner shown at the top of the model picker.
 *  tutorial          Numbered "how to get a key" steps for the guide dialog.
 *
 * CACHING
 * -------
 * `Cache-Control: public, max-age=3600` — Vercel edge caches 1h, the app
 * caches 24h in DataStore. Worst case after your push: users see the new
 * catalog within ~1h (CDN) or immediately via Settings → Refresh models.
 *
 * v5 AUDIT NOTES (2026-12-06)
 * ---------------------------
 *  - Every ID below was checked on 2026-12-06 against the provider's own
 *    docs/changelog (Gemini, OpenAI, Anthropic, Groq, DeepSeek), OpenCode's
 *    docs + live `/inference/go/v1/models`, or OpenRouter's catalog and free
 *    collection. Intelligence ranking comes from the Artificial Analysis
 *    Intelligence Index as shown on openrouter.ai/rankings.
 *  - What changed since v4 (2026-10-23):
 *      Gemini  — Gemini 4 family shipped (Hydrogen has a FREE tier; Neon /
 *                Carbon are the paid flagships). 3.6 / 3.7 Flash are
 *                auto-routed to 3.8 Flash; 3.1 Flash-Lite is on a shutdown
 *                clock (no earlier than 2027-05-07).
 *      OpenAI  — GPT-6.2 Astra ($8/$40) and Sol ($2/$10) launched 2026-11-17.
 *      Claude  — Fable 5.2 ($8/$40) replaces Fable 5.1 ($10/$50).
 *      Groq    — groq/compound and groq/compound-mini were decommissioned
 *                2026-09-21 and now error.
 *      OpenRouter — Inkling, Gemma-4, Laguna, North-mini-code and Dots free
 *                endpoints are gone from the free collection; Nemotron 3
 *                Ultra / 3.5 and ERNIE 5.5 Flash are the live free models.
 *      Zen / Go — GLM 5.1/5.2, Kimi K2.7 Code, DeepSeek V4 Flash and several
 *                free promos were removed; Kimi K3.1 Pro, GLM 5.4, MiniMax M4,
 *                Hy4 / Hy4 flash were added.
 *  - OpenCode Zen/Go serve each model over ONE protocol family
 *    (chat-completions, Responses, Anthropic Messages or Gemini). This app
 *    only speaks chat-completions for them, so only chat-completions
 *    models are listed. Protocols differ between Zen and Go for the same
 *    model (e.g. minimax-m3 is chat-completions on Zen but Messages on Go).
 *  - Per-provider gotchas are called out in comments next to each block.
 */

const CATALOG_VERSION = 5;
const UPDATED_AT = '2026-12-06';

interface ProviderCatalog {
  id: string;
  displayName: string;
  chatCompletionUrl: string | null;
  modelsUrl: string | null;
  openAiCompatible: boolean;
  recommendedModel: string;
  fallbackModels: string[];
  models: string[];
  freeModels: string[];
  retiredModels: Record<string, string>;
  visionSubstrings: string[];
  supportsFiles: boolean;
  filesSubstrings: string[] | null;
  keyPlaceholder: string;
  keyUrl: string;
  keyPrefix: string | null;
  description: string;
  tutorial: string[];
}

const PROVIDERS: ProviderCatalog[] = [
  // ── Google Gemini (native SDK) ─────────────────────────────────────
  // Free tier (Dec 2026): Gemini 4 Hydrogen, 3.8 Flash, 3.5 Flash-Lite and
  // Gemma 4. Gemini 4 Neon / Carbon and 3.1 Pro are PAID ONLY. Hydrogen is the
  // only Gemini 4 model with a free tier, and free-tier content may be used
  // by Google to improve its products. Google no longer publishes per-model
  // free limits — they are shown per project in AI Studio.
  // Prices (per 1M in/out): Hydrogen $1.50/$7.50, Neon $3/$15,
  // Carbon $4/$20 (was $2/$10 promo until 30 Nov), 3.5 Flash-Lite $0.30/$2.50.
  // Dropped: gemini-4-argon (same price as Carbon, weaker than Neon),
  // gemini-3.1-pro-preview (superseded by Gemini 4 Neon), 3.6 Flash (silently
  // routed to 3.8 Flash, not selectable in AI Studio), 3.1 Flash-Lite
  // (replaced by 3.5 Flash-Lite; shutdown no earlier than 2027-05-07).
  // 2.5-series is restricted to projects that already used it (new keys 404/403).
  {
    id: 'gemini',
    displayName: 'Gemini',
    chatCompletionUrl: null,
    modelsUrl: null,
    openAiCompatible: false,
    recommendedModel: 'gemini-3.5-flash-lite',
    fallbackModels: [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
    ],
    models: [
      // Free tier first
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
      'gemma-4-31b-it',
      'gemma-4-26b-a4b-it',
      // Paid flagships
      'gemini-4-neon',
      'gemini-4-carbon',
    ],
    freeModels: [
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-4-hydrogen',
      'gemma-4-31b-it',
      'gemma-4-26b-a4b-it',
    ],
    retiredModels: {
      // Google's own replacement guidance for the 2.5 series
      'gemini-2.5-flash-lite': 'gemini-3.5-flash-lite',
      'gemini-2.5-flash': 'gemini-3.8-flash',
      'gemini-2.5-pro': 'gemini-4-neon',
      // 3.x Flash line: 3.5/3.6 are routed to 3.8, 3.7 is deprecated for 3.8
      'gemini-3.5-flash': 'gemini-3.8-flash',
      'gemini-3.6-flash': 'gemini-3.8-flash',
      'gemini-3.7-flash': 'gemini-3.8-flash',
      'gemini-3.1-flash-lite': 'gemini-3.5-flash-lite',
      // Superseded Pro / flagship models
      'gemini-3.1-pro-preview': 'gemini-4-neon',
      'gemini-4-argon': 'gemini-4-neon',
      // IDs that never existed / were mis-typed in earlier catalog versions
      'gemini-3.1-pro': 'gemini-4-neon',
      'gemini-3.0-pro': 'gemini-4-neon',
      'gemini-3-pro-preview': 'gemini-4-neon',
      'gemini-3.0-flash': 'gemini-3.8-flash',
      'gemini-3-flash': 'gemini-3.8-flash',
      'gemini-3.1-flash': 'gemini-3.8-flash',
    },
    visionSubstrings: ['gemini', 'gemma'],
    supportsFiles: true,
    filesSubstrings: ['gemini'], // Gemma accepts images but not document uploads
    keyPlaceholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyPrefix: 'AIza',
    description:
      "Google's fast multimodal models with a 1M-token context. Gemini 4 Hydrogen, Gemini 3.8 Flash, Flash-Lite and Gemma 4 have a free tier (no card); Gemini 4 Neon and Carbon are the paid flagships.",
    tutorial: [
      'Open Google AI Studio (aistudio.google.com) and sign in with your Google account',
      "Click 'Get API key' in the left sidebar",
      "Click 'Create API key', then pick or create a Google Cloud project",
      'Copy the key (starts with AIza...) and paste it here',
      'Free tier needs no credit card but is rate-limited per project (and free-tier prompts may be used by Google to improve its products); Gemini 4 Neon / Carbon require a billing account. On 429 errors wait a bit or pick a Flash-Lite model',
    ],
  },

  // ── OpenAI ChatGPT (OpenAI-compatible) ─────────────────────────────
  // GPT-6.2 (2026-11-17): Astra = flagship ($8/$40, 20% cheaper than GPT-6
  // Astra), Sol = everyday ($2/$10). GPT-6 Luna = cheap ($0.10/$0.50).
  // Both 6.2 models support Chat Completions + Responses.
  // GOTCHA: gpt-6-astra and gpt-6.1-sol did NOT accept reasoning_effort "none"
  // (gpt-6-sol / gpt-6-luna do), and OpenAI lists migration notes for 6.2 —
  // if the request builder sends "none" or a custom temperature, test it
  // against gpt-6.2-sol / gpt-6.2-astra before relying on it.
  // Dropped: gpt-6.1-sol and gpt-6-astra (replaced by 6.2 at the same / lower
  // price), gpt-5.6-luna and gpt-5.6-terra (GPT-6 Luna / Sol are cheaper and
  // better). `gpt-6-sol` is kept as a fallback only.
  {
    id: 'chatgpt',
    displayName: 'ChatGPT',
    chatCompletionUrl: 'https://api.openai.com/v1/chat/completions',
    modelsUrl: 'https://api.openai.com/v1/models',
    openAiCompatible: true,
    recommendedModel: 'gpt-6-luna',
    fallbackModels: ['gpt-6-luna', 'gpt-6-sol', 'gpt-6.2-sol'],
    models: [
      'gpt-6-luna', // $0.10 / $0.50
      'gpt-6.2-sol', // $2 / $10 — everyday workhorse
      'gpt-6.2-astra', // $8 / $40 — flagship
    ],
    freeModels: [],
    retiredModels: {
      'gpt-5.6-luna': 'gpt-6-luna',
      'gpt-5.6-terra': 'gpt-6.2-sol',
      'gpt-5.6-sol': 'gpt-6.2-sol',
      'gpt-6.1-sol': 'gpt-6.2-sol',
      'gpt-6-astra': 'gpt-6.2-astra',
    },
    visionSubstrings: ['gpt-6', 'gpt-5', 'gpt-4'],
    supportsFiles: true,
    filesSubstrings: ['gpt-6', 'gpt-5', 'gpt-4'], // same families as vision
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.openai.com/api-keys',
    keyPrefix: 'sk-',
    description:
      "OpenAI's GPT-6 family: Luna for cheap everyday chat, Sol for balanced smarts, Astra for the hardest reasoning and coding. GPT-6.2 is the latest generation.",
    tutorial: [
      'Open platform.openai.com and sign in (or create an account)',
      'Add billing: Settings → Billing → payment method (API usage is pay-as-you-go, separate from a Plus subscription)',
      "Open the API Keys page (platform.openai.com/api-keys)",
      "Click '+ Create new secret key', name it Toolz",
      'Copy the key NOW (starts with sk-...) — it is never shown again — and paste it here',
      'Optional: cap spending under Billing → Limits',
    ],
  },

  // ── Groq (OpenAI-compatible, free dev tier) ────────────────────────
  // NOTE (Dec 2026): Groq's self-serve catalog is tiny. Llama 3.1 8B and
  // Llama 3.3 70B are ENTERPRISE-ONLY ("Contact Sales"); so are the
  // muse-spark-open and minimax-m2.7 previews. llama-4-*, mixtral,
  // deepseek-r1-distill, qwen3-32b, mistral-saba, allam-2-7b, qwen3.6-27b
  // and groq/compound(+mini, decommissioned 2026-09-21) are gone.
  // Never re-add those IDs to `models` without removing them from
  // `retiredModels` — they 404.
  // gpt-oss is TEXT-ONLY. Qwen3.8-27B (preview) is the only vision model.
  {
    id: 'groq',
    displayName: 'Groq',
    chatCompletionUrl: 'https://api.groq.com/openai/v1/chat/completions',
    modelsUrl: 'https://api.groq.com/openai/v1/models',
    openAiCompatible: true,
    recommendedModel: 'openai/gpt-oss-20b',
    fallbackModels: [
      'openai/gpt-oss-20b',
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
    ],
    models: [
      // Production (console.groq.com/docs/models)
      'openai/gpt-oss-20b',
      'openai/gpt-oss-120b',
      // Preview (may vanish at short notice)
      'qwen/qwen3.8-27b',
    ],
    // Free plan covers these (Developer plan: ~250K TPM, ~1K RPM)
    freeModels: [
      'openai/gpt-oss-20b',
      'openai/gpt-oss-120b',
      'qwen/qwen3.8-27b',
    ],
    retiredModels: {
      'groq/compound': 'openai/gpt-oss-120b', // decommissioned 21 Sep 2026
      'groq/compound-mini': 'openai/gpt-oss-20b', // decommissioned 21 Sep 2026
      'llama-3.1-8b-instant': 'openai/gpt-oss-20b', // shut down 16 Aug 2026 on free/dev tiers
      'llama-3.1-8b-versatile': 'openai/gpt-oss-20b',
      'llama3-8b-8192': 'openai/gpt-oss-20b',
      'allam-2-7b': 'openai/gpt-oss-20b',
      'llama-3.3-70b-versatile': 'openai/gpt-oss-120b', // enterprise-only now
      'meta-llama/llama-4-behemoth-288b': 'openai/gpt-oss-20b',
      'meta-llama/llama-4-maverick-17b': 'openai/gpt-oss-20b',
      'meta-llama/llama-4-scout-17b': 'openai/gpt-oss-20b',
      'meta-llama/llama-4-maverick-17b-128e-instruct': 'openai/gpt-oss-20b',
      'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-20b',
      'meta-llama/llama-3.3-70b-instruct': 'openai/gpt-oss-120b',
      'meta-llama/llama-3.1-8b-instruct': 'openai/gpt-oss-20b',
      'deepseek/deepseek-r1-distill-70b': 'openai/gpt-oss-120b',
      'deepseek-r1-distill-llama-70b': 'openai/gpt-oss-120b',
      'qwen/qwen3-vl-32b-instruct': 'qwen/qwen3.8-27b',
      'qwen/qwen3-32b': 'qwen/qwen3.8-27b',
      'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b', // shut down 14 Sep 2026
      'mistral/mistral-saba-24b': 'openai/gpt-oss-120b',
      'mixtral-8x7b-32768': 'openai/gpt-oss-120b',
      'moonshotai/kimi-k2-instruct': 'openai/gpt-oss-120b',
      'minimaxai/minimax-m2.7': 'openai/gpt-oss-120b', // enterprise-only preview
      'meta-models/muse-spark-open': 'openai/gpt-oss-120b', // enterprise-only preview
    },
    visionSubstrings: ['vision', 'vl', 'qwen'],
    supportsFiles: false,
    filesSubstrings: null,
    keyPlaceholder: 'gsk_...',
    keyUrl: 'https://console.groq.com/keys',
    keyPrefix: 'gsk_',
    description:
      'Extremely low-latency inference on LPUs with a free tier. GPT-OSS 20B/120B for text, Qwen3.8-27B for images. Llama models are now enterprise-only.',
    tutorial: [
      'Open console.groq.com and sign in (Google or GitHub works)',
      "Open 'API Keys' in the left sidebar",
      "Click 'Create API Key', name it Toolz, Submit",
      'Copy the key (starts with gsk_...) and paste it here — free tier, no card needed',
      'Free tier has per-minute and daily limits that reset automatically; on 429 errors wait a bit or pick gpt-oss-20b',
    ],
  },

  // ── Anthropic Claude (native Messages API, all multimodal) ─────────
  // Current lineup (Dec 2026): Haiku 5.5 ($0.10/$0.50), Sonnet 5.5 ($2/$10),
  // Opus 5.5 ($4/$20, Anthropic's recommended daily driver), Fable 5.2
  // ($8/$40, #1 on Artificial Analysis — cheaper than Fable 5.1's $10/$50).
  // IDs are dateless and pinned. Older 4.x/5.0/5.1 models still work but are
  // intentionally left out of the picker.
  {
    id: 'claude',
    displayName: 'Claude',
    chatCompletionUrl: null,
    modelsUrl: null,
    openAiCompatible: false,
    recommendedModel: 'claude-haiku-5-5',
    fallbackModels: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-haiku-4-5'],
    models: [
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
      'claude-fable-5-2',
    ],
    freeModels: [],
    retiredModels: {
      'claude-fable-5-1': 'claude-fable-5-2',
      'claude-fable-5': 'claude-fable-5-2',
    },
    visionSubstrings: [''], // all Claude 4/5 models natively support vision
    supportsFiles: true,
    filesSubstrings: null,
    keyPlaceholder: 'sk-ant-...',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyPrefix: 'sk-ant-',
    description:
      "Anthropic's Claude 5.5 family: Haiku for fast, cheap chat, Sonnet for everyday work, Opus for top-tier reasoning and coding, Fable 5.2 for the hardest jobs. 1M context.",
    tutorial: [
      'Open console.anthropic.com and sign in (or create an account)',
      'Add billing: Settings → Billing → add a card (API is pay-as-you-go)',
      "Go to Settings → API Keys (console.anthropic.com/settings/keys)",
      "Click 'Create Key' and name it Toolz",
      'Copy the key (starts with sk-ant-...) and paste it here',
    ],
  },

  // ── DeepSeek (OpenAI-compatible) ───────────────────────────────────
  // deepseek-chat / deepseek-reasoner retired 2026-07-24. The Flash line is
  // addressed as `deepseek-flash` (served by DeepSeek-V4.1-Flash-1017,
  // accepts images, thinking togglable). `deepseek-v4-flash` and
  // `deepseek-v4-flash-vision-exp` still resolve but are legacy aliases.
  // `deepseek-v4-pro` (V4-Pro-0813) went GA 2026-08-13 and is priced well above
  // Flash. Peak/off-peak pricing applies (off-peak = half price; peak is
  // Mon–Fri Beijing business hours). Both models: 1M context.
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    chatCompletionUrl: 'https://api.deepseek.com/v1/chat/completions',
    modelsUrl: 'https://api.deepseek.com/v1/models',
    openAiCompatible: true,
    recommendedModel: 'deepseek-flash',
    fallbackModels: ['deepseek-flash', 'deepseek-v4-pro'],
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    freeModels: [],
    retiredModels: {
      'deepseek-chat': 'deepseek-flash',
      'deepseek-reasoner': 'deepseek-flash',
      'deepseek-v4-flash': 'deepseek-flash',
      'deepseek-v4-flash-vision-exp': 'deepseek-flash',
      'deepseek-v4.1-flash': 'deepseek-flash',
    },
    visionSubstrings: ['vision', 'vl', 'flash'],
    supportsFiles: false,
    filesSubstrings: null,
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyPrefix: 'sk-',
    description:
      'Extremely cost-efficient open-weight V4 models with top-tier coding and math. deepseek-flash is fast and cheap (and sees images); deepseek-v4-pro is stronger. Off-peak hours are half price. No free tier.',
    tutorial: [
      'Open platform.deepseek.com and sign in (or create an account)',
      'Top up a small balance — usage is pay-per-use and very cheap',
      "Open 'API Keys' in the sidebar (platform.deepseek.com/api_keys)",
      "Click 'Create API Key' and name it Toolz",
      'Copy the key (starts with sk-...) and paste it here',
    ],
  },

  // ── OpenRouter (OpenAI-compatible hub, :free models cost $0) ───────
  // Free catalog verified against openrouter.ai/collections/free-models on
  // 2026-12-06. :free endpoints are limited to 20 req/min and 50 req/day
  // (1,000/day after a one-time $10 credit top-up) and free IDs rotate often.
  // `openrouter/free` is a router that always picks a currently-working free
  // model — it's the last-resort fallback.
  // Gone since v4 (mapped in retiredModels): thinkingmachines/inkling(+small),
  // nvidia/nemotron-3-super-120b-a12b, google/gemma-4-*:free, poolside/laguna-*,
  // cohere/north-mini-code, dots-studio/dots-3-note-preview.
  // Not listed on purpose: perplexity/pplx-decider*, scaledown/toolcall,
  // particle-ai/particle-1, liquid/lfm-3-1.7b (niche/tiny), stealth/* and
  // embedding/rerank models.
  // Prices (per 1M in/out) in comments are list prices; OpenRouter routes to
  // the cheapest provider so real cost can be lower. Order: Free → Cheap →
  // Value → Flagship.
  // UNVERIFIED SLUGS: google/gemini-4-hydrogen and google/gemini-4-neon follow
  // the confirmed google/gemini-4-argon naming; the app's 404 recovery will
  // catch a typo, but spot-check them in the OpenRouter model list.
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    chatCompletionUrl: 'https://openrouter.ai/api/v1/chat/completions',
    modelsUrl: 'https://openrouter.ai/api/v1/models',
    openAiCompatible: true,
    recommendedModel: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    fallbackModels: [
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'baidu/ernie-5.5-flash-preview:free',
      'openrouter/free',
    ],
    models: [
      // ── Free (:free) — $0 ──
      'nvidia/nemotron-3-ultra-550b-a55b:free', // 550B MoE, most-used free model
      'nvidia/nemotron-3.5-super-vl:free', // vision
      'baidu/ernie-5.5-flash-preview:free',
      'nvidia/nemotron-3.5-lightning:free', // fastest
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', // image/video/audio input
      'openrouter/free', // auto-router across whatever is free right now
      // ── Cheap ──
      'openai/gpt-6-luna', // $0.10 / $0.50
      'tencent/hy4-flash', // ≈$0.04 / $0.14, 1M ctx, vision
      'deepseek/deepseek-v4.1-flash', // ≈$0.05–0.30 / $0.20–1.20 (most-used paid model family)
      'z-ai/glm-5.3-flash', // ≈$0.08 / $0.25
      'xiaomi/mimo-v2.6-flash', // $0.14 / $0.28
      'anthropic/claude-haiku-5.5', // $0.10 / $0.50
      'google/gemini-3.8-flash', // $0.75 / $3.75 (promo through 31 Dec)
      'openai/gpt-oss-120b',
      // ── Strong value ──
      'xiaomi/mimo-v2.6-pro', // $0.435 / $0.87 — top open-weights on AA
      'deepseek/deepseek-v4-pro-0813', // $0.66 / $1.98 off-peak
      'z-ai/glm-5.3', // ≈$1.1–1.4 / $3.4–4.4
      'moonshotai/kimi-k3.1-pro', // ≈$2 / $8 — Kimi flagship
      'google/gemini-4-hydrogen', // $1.50 / $7.50 — Google's everyday default
      'anthropic/claude-sonnet-5.5', // $2 / $10 — AA 55
      'openai/gpt-6.2-sol', // $2 / $10
      'qwen/qwen3.8-max-0902', // $2 / $6
      'x-ai/grok-4.7', // $2 / $6
      // ── Flagship ──
      'google/gemini-4-neon', // $3 / $15 — AA 62
      'anthropic/claude-opus-5.5', // $4 / $20 — AA 59
      'openai/gpt-6.2-astra', // $8 / $40 — AA 62
      'anthropic/claude-fable-5.2', // $8 / $40 — AA #1 (65)
    ],
    freeModels: [
      'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3.5-super-vl:free',
      'baidu/ernie-5.5-flash-preview:free',
      'nvidia/nemotron-3.5-lightning:free',
      'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
      'openrouter/free',
    ],
    retiredModels: {
      // :free endpoints that disappeared from OpenRouter's live free list
      'thinkingmachines/inkling:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'thinkingmachines/inkling-small:free': 'nvidia/nemotron-3.5-lightning:free',
      'nvidia/nemotron-3-super-120b-a12b:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'nvidia/nemotron-3-nano-30b-a3b:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'google/gemma-4-31b-it:free': 'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-4-26b-a4b-it:free': 'nvidia/nemotron-3.5-super-vl:free',
      'google/gemma-3-27b-it:free': 'nvidia/nemotron-3.5-super-vl:free',
      'poolside/laguna-s-2.1:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'poolside/laguna-xs-2.1:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'cohere/north-mini-code:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'dots-studio/dots-3-note-preview:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'deepseek/deepseek-chat:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'deepseek/deepseek-r1:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'deepseek/deepseek-chat-v3-0324:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'meta-llama/llama-4-scout:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'meta-llama/llama-4-maverick:free': 'nvidia/nemotron-3-ultra-550b-a55b:free',
      'qwen/qwen3-coder:free': 'nvidia/nemotron-3-ultra-550b-a55b:free', // removed July 19, 2026
      'openai/gpt-oss-120b:free': 'openai/gpt-oss-120b',
      'openai/gpt-oss-20b:free': 'openai/gpt-oss-120b',
      // Superseded paid models (newer one is the same price or cheaper)
      'openai/gpt-6.1-sol': 'openai/gpt-6.2-sol',
      'openai/gpt-6-astra': 'openai/gpt-6.2-astra',
      'anthropic/claude-fable-5.1': 'anthropic/claude-fable-5.2',
      'moonshotai/kimi-k3': 'moonshotai/kimi-k3.1-pro',
      'google/gemini-4-argon': 'google/gemini-4-neon',
    },
    visionSubstrings: [
      'vision', 'vl', 'gemini', 'claude', 'gpt-6', 'gpt-5', 'gpt-4', 'qwen',
      'gemma', 'nemotron-3.5-super', 'nemotron-3-nano-omni', 'mimo', 'grok',
      'kimi', 'hy4', 'glm-5.3', 'deepseek-v4.1',
    ],
    supportsFiles: true,
    filesSubstrings: ['claude', 'gemini', 'gpt-6', 'gpt-5', 'gpt-4'],
    keyPlaceholder: 'sk-or-...',
    keyUrl: 'https://openrouter.ai/keys',
    keyPrefix: 'sk-or-',
    description:
      'One API for almost any model. Models ending in :free cost $0 (rate-limited: 50 requests/day, 1,000 after a one-time $10 top-up). "openrouter/free" auto-picks a working free model.',
    tutorial: [
      'Open openrouter.ai and sign in (Google or GitHub works)',
      'Optional: add credits for paid models — models ending in :free work with zero balance (20 requests/min, 50/day; a one-time $10 top-up raises that to 1,000/day)',
      "Open Keys (openrouter.ai/keys)",
      "Click 'Create Key' and name it Toolz",
      'Copy the key (starts with sk-or-...) and paste it here',
    ],
  },

  // ── OpenCode Zen (OpenAI-compatible gateway) ───────────────────────
  // Docs: https://opencode.ai/docs/zen.md — live list at
  // /inference/v1/models. Only models whose Zen endpoint is chat-completions
  // ("CC" in the docs table) are listed. GPT / Claude / Gemini / Grok / Muse /
  // Qwen3.8-Flash / Qwen3.6-Plus use the Responses, Messages or Gemini
  // protocols on Zen and can't be called from here.
  // CAVEAT (stated in Zen's docs, 2026-12-06): "Free chat models require
  // OpenCode. Other clients must use paid models or Go." So the FREE ids below
  // may 401/403 from this app. recommendedModel and fallbackModels are all
  // PAID for that reason. Test one free model with a real key; if it fails,
  // delete the free ids from `models` + `freeModels` and re-point their
  // `retiredModels` entries at `glm-5.3-flash`.
  // Free models are limited-time promos. Privacy: Big Pickle and MiMo free may
  // train on prompts; NVIDIA free endpoints are trial-only and logged.
  // Removed since v4: glm-5.3-flash-free, nemotron-3-ultra-free, beam-free,
  // longcat-2.5-preview-free (gone); kimi-k2.7-code, glm-5.1/5.2 (deprecated
  // Nov/Dec 2026); kimi-k3 (superseded by kimi-k3.1-pro at $2/$10).
  {
    id: 'opencode-zen',
    displayName: 'OpenCode Zen',
    chatCompletionUrl: 'https://opencode.ai/inference/openai/v1/chat/completions',
    modelsUrl: 'https://opencode.ai/inference/v1/models',
    openAiCompatible: true,
    recommendedModel: 'glm-5.3-flash',
    fallbackModels: [
      'glm-5.3-flash',
      'deepseek-v4.1-flash',
      'minimax-m3',
      'glm-5.3',
    ],
    models: [
      // Cheap (paid) — safe defaults
      'glm-5.3-flash', // $0.15 / $0.50
      'deepseek-v4.1-flash', // $0.12 / $0.48
      'minimax-m3', // $0.30 / $1.20
      // FREE ($0, limited time — see CAVEAT above)
      'deepseek-v4.1-flash-free',
      'mimo-v2.6-flash-free',
      'nemotron-3.5-super-vl-free',
      'nemotron-3.5-lightning-free',
      'hy4-flash-free',
      'iceman-free',
      'big-pickle',
      // Strong value
      'glm-5.3', // $0.56 / $1.76
      'mistral-large-4', // $0.68 / $2.09 (50% off)
      'kimi-k2.6', // $0.95 / $4.00
      'deepseek-v4-pro', // $1.74 / $3.48
      'qwen3.8-max', // $2 / $6
      'kimi-k3.1-pro', // $2 / $10
    ],
    freeModels: [
      'deepseek-v4.1-flash-free',
      'mimo-v2.6-flash-free',
      'nemotron-3.5-super-vl-free',
      'nemotron-3.5-lightning-free',
      'hy4-flash-free',
      'iceman-free',
      'big-pickle',
    ],
    retiredModels: {
      // Free models that left Zen → another live FREE model (never a paid one)
      'glm-5.3-flash-free': 'deepseek-v4.1-flash-free',
      'nemotron-3-ultra-free': 'nemotron-3.5-super-vl-free',
      'beam-free': 'deepseek-v4.1-flash-free',
      'longcat-2.5-preview-free': 'deepseek-v4.1-flash-free',
      'muse-spark-1.3-contributor-free': 'deepseek-v4.1-flash-free',
      'muse-spark-1.2-contributor-free': 'deepseek-v4.1-flash-free',
      'mimo-v2.5-free': 'mimo-v2.6-flash-free',
      'ling-3.0-flash-fin-free': 'deepseek-v4.1-flash-free',
      'deepseek-v4-flash-free': 'deepseek-v4.1-flash-free',
      // Renamed / deprecated
      'deepseek-v4-flash': 'deepseek-v4.1-flash',
      'minimax-m2.7': 'minimax-m3',
      'minimax-m2.5': 'minimax-m3',
      'kimi-k2.7-code': 'kimi-k3.1-pro', // deprecated 1 Dec 2026
      'kimi-k2.5': 'kimi-k2.6',
      'kimi-k3': 'kimi-k3.1-pro',
      'glm-5.1': 'glm-5.3', // deprecated 19 Nov 2026
      'glm-5.2': 'glm-5.3', // deprecated 19 Nov 2026
      // Now Responses / Messages / Gemini protocol only → not callable via chat-completions
      'qwen3.6-plus': 'qwen3.8-max',
      'qwen3.7-plus': 'qwen3.8-max',
      'gpt-5.6-luna': 'glm-5.3-flash',
      'gpt-6-luna': 'glm-5.3-flash',
      'gemini-3.5-flash': 'deepseek-v4.1-flash',
      'gemini-3-flash': 'deepseek-v4.1-flash',
      'claude-haiku-4-5': 'glm-5.3-flash',
      'claude-sonnet-5': 'qwen3.8-max',
      'claude-sonnet-5-5': 'qwen3.8-max',
      'grok-4.5': 'kimi-k3.1-pro',
      'muse-spark-1.3': 'glm-5.3',
    },
    visionSubstrings: [
      'vision', 'vl', 'kimi', 'qwen', 'mimo', 'deepseek-v4.1-flash',
    ],
    supportsFiles: true, // gateway accepts attachments; model may ignore
    filesSubstrings: null,
    keyPlaceholder: 'Paste key from opencode.ai/auth',
    keyUrl: 'https://opencode.ai/auth',
    keyPrefix: null,
    description:
      'Curated gateway by the OpenCode team (opencode.ai). Pay-as-you-go with very cheap models (GLM-5.3 Flash, DeepSeek V4.1 Flash, MiniMax M3) plus limited-time free promos. OpenAI-compatible chat models only.',
    tutorial: [
      'Open opencode.ai/auth and sign in',
      'Add billing details / buy credits (pay-as-you-go; the cheap models cost a few cents per million tokens)',
      'Copy your API key from the dashboard and paste it here',
      'Start with glm-5.3-flash or deepseek-v4.1-flash. FREE-badged models are limited-time promos and OpenCode says some only work inside OpenCode clients — if one returns an auth error, switch to a paid model',
      'Track usage in the same dashboard',
    ],
  },

  // ── OpenCode Go (OpenAI-compatible, subscription) ──────────────────
  // Docs: https://opencode.ai/docs/console/go.md — Go $10/mo, Go Plus $40/mo.
  // Live list: /inference/go/v1/models (each model has an `api` object keyed
  // by protocol). Only chat-completions models are listed. On Go these use
  // other protocols and are NOT callable here: Responses → grok-4.7,
  // gpt-6-luna, gpt-5.6-luna, muse-spark-*, subq-savant-1.4-free;
  // Messages → claude-haiku-5-5, minimax-m3, qwen3.7-plus, qwen3.8-max,
  // qwen3.8-flash, qwen4-max; Google → gemini-4-argon.
  // Protocol for glm-5.3-flash, glm-5.4, hy4-flash, mimo-*, minimax-m3.1-flash
  // and kimi-k3.1-pro is not spelled out in the docs (only exceptions are
  // listed) — they are inferred to be chat-completions, as `deepseek-v4.1-flash`,
  // `glm-5.3`, `kimi-k3`, `hy4` and `minimax-m4` are confirmed to be.
  // DeepSeek models need "Global" region enabled in the workspace's Privacy
  // settings. Go is meant for coding-agent traffic; users must be on a
  // single-member workspace. "Contributor" / "-free" models may use your
  // prompts to train models.
  {
    id: 'opencode-go',
    displayName: 'OpenCode Go',
    chatCompletionUrl: 'https://opencode.ai/inference/go/openai/v1/chat/completions',
    modelsUrl: 'https://opencode.ai/inference/go/v1/models',
    openAiCompatible: true,
    recommendedModel: 'glm-5.3-flash',
    fallbackModels: [
      'glm-5.3-flash',
      'deepseek-v4.1-flash',
      'mimo-v2.6-flash',
      'minimax-m3.1-flash',
    ],
    models: [
      // Fast/cheap first
      'glm-5.3-flash',
      'deepseek-v4.1-flash',
      'mimo-v2.6-flash',
      'minimax-m3.1-flash',
      'hy4-flash',
      // Zero-priced promos (data-sharing "contributor" models)
      'beam-contributor',
      'iceman-contributor-free',
      // Strong value
      'glm-5.3',
      'glm-5.4',
      'kimi-k3.1-pro',
      'mimo-v2.6-pro', // top open-weights model on Artificial Analysis
      'deepseek-v4-pro',
      'minimax-m4',
      'hy4',
    ],
    freeModels: ['beam-contributor', 'iceman-contributor-free'],
    retiredModels: {
      // Renamed / dropped from Go
      'glm-5.1': 'glm-5.3',
      'glm-5.2': 'glm-5.3',
      'kimi-k2.6': 'kimi-k3.1-pro',
      'kimi-k2.7-code': 'kimi-k3.1-pro',
      'kimi-k3': 'kimi-k3.1-pro', // superseded by K3.1 Pro
      'deepseek-v4-flash': 'deepseek-v4.1-flash',
      'deepseek-v4-flash-vision-exp': 'deepseek-v4.1-flash',
      'minimax-m2.7': 'minimax-m3.1-flash',
      'hy4-preview': 'hy4', // preview → GA
      'hy3': 'hy4',
      'beam-free': 'beam-contributor',
      'longcat-2.5-preview-free': 'glm-5.3-flash',
      // Now Messages / Responses / Gemini protocol only → not callable via chat-completions
      'minimax-m3': 'minimax-m3.1-flash',
      'qwen3.6-plus': 'glm-5.3',
      'qwen3.7-plus': 'glm-5.3',
      'qwen3.7-max': 'glm-5.3',
      'qwen3.8-max': 'glm-5.3',
      'qwen4-max': 'glm-5.4',
      'qwen3.8-flash': 'glm-5.3-flash',
      'muse-spark-1.3-contributor': 'glm-5.3-flash',
      'muse-spark-1.2-contributor': 'glm-5.3-flash',
      'grok-4.6': 'glm-5.3',
      'grok-4.7': 'glm-5.3',
      'gpt-5.6-luna': 'glm-5.3-flash',
      'gpt-6-luna': 'glm-5.3-flash',
      'claude-haiku-5-5': 'glm-5.3-flash',
      'gemini-4-argon': 'glm-5.4',
    },
    visionSubstrings: ['vision', 'vl', 'kimi', 'mimo', 'deepseek-v4.1-flash', 'beam'],
    supportsFiles: true, // gateway accepts attachments; model may ignore
    filesSubstrings: null,
    keyPlaceholder: 'Paste key from opencode.ai/auth',
    keyUrl: 'https://opencode.ai/auth',
    keyPrefix: null,
    description:
      'Low-cost subscription ($10/mo Go, $40/mo Go Plus) for strong open models: GLM-5.3/5.4, Kimi K3.1 Pro, DeepSeek V4, MiMo-V2.6, MiniMax, Hy4. OpenAI-compatible chat models only.',
    tutorial: [
      'Open opencode.ai/auth and sign in',
      'Subscribe to OpenCode Go ($10/month) or Go Plus ($40/month) — single-member workspace only',
      'Copy your Go API key from the dashboard and paste it here',
      'Pick a Go model (e.g. glm-5.3-flash) and chat. DeepSeek models need "Global" enabled under Settings → Privacy → Regions',
      'Watch the 5-hour / weekly / monthly usage meters in the console; free models keep working after you hit the limit',
    ],
  },
];

const DISCLAIMER_TEXT =
  'Higher-tier models are smarter but consume more tokens. Flash, Hydrogen, Haiku, Luna, and Mini models are usually best for everyday mobile use.';

const API_KEY_SUGGESTION =
  'Using your own API key gives you the best availability and the most predictable experience.';

/** The exact payload `GET /api/models` serves (app consumes this shape). */
export function buildCatalog() {
  return {
    version: CATALOG_VERSION,
    updatedAt: UPDATED_AT,
    providers: PROVIDERS,
    disclaimerText: DISCLAIMER_TEXT,
    apiKeySuggestion: API_KEY_SUGGESTION,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  // Edge-cached 1h; the app additionally caches 24h and offers manual refresh.
  res.setHeader('Cache-Control', 'public, max-age=3600');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

  return res.status(200).json(buildCatalog());
}