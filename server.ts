import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { ALLOWED_FONTS } from './src/data/fonts.ts';
import { DEFAULT_SECTION_ORDER, SECTION_TEMPLATES } from './src/data/templates.ts';
import { applyAiToolCalls } from './src/utils/storeConfigEngine.ts';
import type { AiToolCall, SelectedElementTarget, StoreConfig } from './src/types/store.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

const AI_MODEL = 'gemini-3.5-flash-lite';

const DESIGN_TOOLS = [
  {
    type: 'function' as const,
    name: 'setTheme',
    description:
      'Change the storefront primaryColor and/or secondaryColor. Use valid hex codes (#RRGGBB) or standard color names (e.g., "#DC2626" for red/lal, "#059669" for green/sobuj, "#2563EB" for blue/nil, "#EA580C" for orange/komola, "#4338CA" for indigo, "#18181B" for black/kalo).',
    parameters: {
      type: 'object',
      properties: {
        primaryColor: {
          type: 'string',
          description: 'Primary brand & button color in #RRGGBB hex format.',
        },
        secondaryColor: {
          type: 'string',
          description: 'Secondary accent/dark surface color in #RRGGBB hex format.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'setFont',
    description: `Change the storefront typography font family. Allowed values: ${ALLOWED_FONTS.join(
      ', '
    )}. Recommend "Hind Siliguri" or "Noto Sans Bengali" for Bangla-friendly storefronts, "Playfair Display" for editorial luxury, or "Outfit"/"DM Sans"/"Plus Jakarta Sans" for modern retail.`,
    parameters: {
      type: 'object',
      properties: {
        fontFamily: {
          type: 'string',
          description: `One of: ${ALLOWED_FONTS.join(', ')}`,
        },
      },
      required: ['fontFamily'],
    },
  },
  {
    type: 'function' as const,
    name: 'updateText',
    description:
      'Update plain text copy (never HTML) for a specific homepage section. Subtitle max 100 chars, buttonText max 20 chars.',
    parameters: {
      type: 'object',
      properties: {
        sectionId: {
          type: 'string',
          description: `One of: ${DEFAULT_SECTION_ORDER.join(', ')}`,
        },
        field: {
          type: 'string',
          description: 'One of: promoTitle, title, subtitle, buttonText',
        },
        value: {
          type: 'string',
          description: 'Plain text replacement value without HTML tags.',
        },
        lang: {
          type: 'string',
          description: 'Language slot to update: "en" or "bn".',
        },
      },
      required: ['sectionId', 'field', 'value'],
    },
  },
  {
    type: 'function' as const,
    name: 'switchTemplate',
    description:
      'Switch the visual layout template of a homepage section while preserving all vendor texts. For "intro", valid templates are "classic", "modern", "minimal".',
    parameters: {
      type: 'object',
      properties: {
        sectionId: {
          type: 'string',
          description: `One of: ${DEFAULT_SECTION_ORDER.join(', ')}`,
        },
        template: {
          type: 'string',
          description:
            'Template ID. Intro: classic, modern, minimal. Banners: grid-3, split-wide. Categories: round-cards, square-cards. OfferBanner: banner-dark, banner-split. Footer: footer-columns, footer-compact.',
        },
      },
      required: ['sectionId', 'template'],
    },
  },
  {
    type: 'function' as const,
    name: 'toggleSection',
    description: 'Show or hide a homepage section.',
    parameters: {
      type: 'object',
      properties: {
        sectionId: {
          type: 'string',
          description: `One of: ${DEFAULT_SECTION_ORDER.join(', ')}`,
        },
        visible: {
          type: 'boolean',
          description: 'true to show the section, false to hide it.',
        },
      },
      required: ['sectionId', 'visible'],
    },
  },
  {
    type: 'function' as const,
    name: 'reorderSections',
    description:
      'Move a homepage section up, down, to the top (right below intro), to the bottom (above footer), or to a specific 0-based targetIndex.',
    parameters: {
      type: 'object',
      properties: {
        sectionId: {
          type: 'string',
          description: `Section to move. One of: ${DEFAULT_SECTION_ORDER.join(', ')}`,
        },
        direction: {
          type: 'string',
          description: 'One of: "up", "down", "top", "bottom"',
        },
        targetIndex: {
          type: 'number',
          description: 'Optional 0-based position index.',
        },
        beforeSectionId: {
          type: 'string',
          description: 'Optional sectionId to place this section right before.',
        },
      },
      required: ['sectionId'],
    },
  },
  {
    type: 'function' as const,
    name: 'styleElement',
    description:
      'Style a specific selected element (button, title, subtitle, promoTitle, or section background) without changing unrelated parts of the storefront. Ideal when the vendor selected a specific element (like the Shop Collection button) and says "make its background black" / "বাটনটার ব্যাকগ্রাউন্ড যেন কালো হয়" / "make it pill shaped" / "make text bigger".',
    parameters: {
      type: 'object',
      properties: {
        sectionId: {
          type: 'string',
          description: `Section containing the element. One of: ${DEFAULT_SECTION_ORDER.join(', ')}`,
        },
        elementKind: {
          type: 'string',
          description: 'Which element to style: "section", "promoTitle", "title", "subtitle", or "button".',
        },
        backgroundColor: {
          type: 'string',
          description: 'Optional background color in #RRGGBB hex format (e.g. "#111827" for black/kalo, "#DC2626" for red/lal, "#FFFFFF" for white/sada).',
        },
        textColor: {
          type: 'string',
          description: 'Optional text color in #RRGGBB hex format.',
        },
        borderColor: {
          type: 'string',
          description: 'Optional border color in #RRGGBB hex format.',
        },
        borderRadius: {
          type: 'string',
          description: 'Optional corner radius: "none", "sm", "md", "lg", or "full" (pill).',
        },
        fontSize: {
          type: 'string',
          description: 'Optional size scale: "sm", "md", "lg", or "xl".',
        },
        fontWeight: {
          type: 'string',
          description: 'Optional font weight: "normal", "medium", "semibold", "bold", or "extrabold".',
        },
        reset: {
          type: 'boolean',
          description: 'Set true to reset custom styles on this element back to default theme.',
        },
      },
      required: ['sectionId', 'elementKind'],
    },
  },
];

function buildSystemInstruction(
  config: StoreConfig,
  selectedTarget?: SelectedElementTarget | null
): string {
  const sectionSummary = config.sectionOrder
    .map(
      (id, idx) =>
        `${idx + 1}. ${id} (visible=${config.sections[id].visible}, template=${config.sections[id].template}, title_en="${config.sections[id].texts.en.title}", title_bn="${config.sections[id].texts.bn.title}", button_en="${config.sections[id].texts.en.buttonText}")`
    )
    .join('\n');

  const templateSummary = Object.entries(SECTION_TEMPLATES)
    .map(([id, list]) => `${id}: ${list.map((t) => t.id).join(', ')}`)
    .join(' | ');

  const targetContext = selectedTarget
    ? `\nACTIVE SELECTED TARGET (the vendor clicked the AI icon directly on this element/section):
- sectionId: "${selectedTarget.sectionId}"
- elementKind: "${selectedTarget.elementKind}" (${selectedTarget.labelEn} / ${selectedTarget.labelBn})
- IMPORTANT: Unless the vendor explicitly mentions changing the whole site or a different section, apply their request directly to THIS selected target!
  * If elementKind is "button" and they say "ব্যাকগ্রাউন্ড কালো করো" / "make background black" / "make it pill" / "change text color", call styleElement({ sectionId: "${selectedTarget.sectionId}", elementKind: "button", ... })!
  * If elementKind is "button" and they ask to change the label/text, call updateText({ sectionId: "${selectedTarget.sectionId}", field: "buttonText", ... })!
  * If elementKind is "title", "subtitle", or "promoTitle", use styleElement for visual styling (color, size, weight, background) and updateText for wording edits.
  * If elementKind is "section", use styleElement({ sectionId: "${selectedTarget.sectionId}", elementKind: "section", backgroundColor: ... }) for background changes, switchTemplate for layout changes, reorderSections to move it, or toggleSection to hide it.`
    : '';

  return `You are the AI Design Assistant inside Scalenow Store Builder.
Vendors write to you in Bangla (বাংলা), English, or Banglish (Romanized Bangla like "button ta lal koro", "বাটনটার ব্যাকগ্রাউন্ড যেন কালো হয়", "font change koro", "offer section upore nao").

STRICT RULES:
1. You may ONLY modify the storefront by calling the provided tool functions: setTheme, setFont, updateText, switchTemplate, toggleSection, reorderSections, styleElement.
2. NEVER output raw HTML, CSS, or code blocks.
3. Always match the user's language and script in your reply (Bangla -> Bangla, Banglish -> friendly Bangla or Banglish, English -> English).
4. After tools execute, briefly explain exactly what changed in 1-2 friendly sentences and remind them they can click Undo if they want to revert.
5. If a request is unclear, ambiguous, or unsupported (e.g., adding payment gateways, editing custom CSS, or deleting products), politely explain what you can and cannot change or ask a brief clarifying question without calling tools.
6. When the user says "ফন্টটা একটু বদলে দাও" or "change the font" without specifying which font, pick a thoughtful different font from the allowed list (e.g., "Hind Siliguri" or "Noto Sans Bengali" or "Playfair Display", different from the current font "${config.theme.fontFamily}") and apply it immediately!
7. When the user says "offer section upore nao" or "move offer up", move "specialOffers" with direction="top" (or "up").
${targetContext}

CURRENT STORE STATE:
- Business type: ${config.businessType}
- Store language: ${config.storeLanguage}
- Primary color: ${config.theme.primaryColor}
- Secondary color: ${config.theme.secondaryColor}
- Font family: ${config.theme.fontFamily}
- Allowed fonts: ${ALLOWED_FONTS.join(', ')}
- Section templates: ${templateSummary}
- Current section order:
${sectionSummary}`;
}

app.post('/api/ai-design', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      error:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable the AI Design Assistant.',
    });
    return;
  }

  const body = req.body as {
    message?: string;
    storeConfig?: StoreConfig;
    selectedTarget?: SelectedElementTarget | null;
  };

  const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
  const storeConfig = body.storeConfig;
  const selectedTarget = body.selectedTarget ?? null;

  if (!userMessage || !storeConfig || !storeConfig.sections || !Array.isArray(storeConfig.sectionOrder)) {
    res.status(400).json({ error: 'Valid message and storeConfig are required.' });
    return;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = buildSystemInstruction(storeConfig, selectedTarget);

  try {
    const turn1 = await ai.interactions.create({
      model: AI_MODEL,
      input: userMessage,
      system_instruction: systemInstruction,
      tools: DESIGN_TOOLS,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const functionCalls = (turn1.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call'
    );

    if (functionCalls.length === 0) {
      res.json({
        reply:
          turn1.output_text?.trim() ||
          'Could you clarify which color, font, template, text, or section you would like me to update?',
        updatedConfig: storeConfig,
        appliedChanges: [],
        didChange: false,
      });
      return;
    }

    const toolCalls: AiToolCall[] = functionCalls.map((fc) => ({
      name: fc.name as AiToolCall['name'],
      args: (fc.arguments && typeof fc.arguments === 'object'
        ? fc.arguments
        : {}) as Record<string, unknown>,
    }));

    const execution = applyAiToolCalls(storeConfig, toolCalls);

    const resultSteps = functionCalls.map((fc, idx) => {
      const singleCall = toolCalls[idx];
      const singleCheck = applyAiToolCalls(storeConfig, [singleCall]);
      const payload =
        singleCheck.errors.length > 0
          ? { status: 'error', error: singleCheck.errors[0] }
          : {
              status: 'ok',
              applied: singleCheck.appliedChanges[0]?.summaryEn ?? 'Applied',
            };
      return {
        type: 'function_result' as const,
        call_id: fc.id,
        name: fc.name,
        result: JSON.stringify(payload),
      };
    });

    const turn2 = await ai.interactions.create({
      model: AI_MODEL,
      input: [
        { type: 'user_input', content: [{ type: 'text', text: userMessage }] },
        ...(turn1.steps ?? []),
        ...resultSteps,
      ],
      system_instruction: systemInstruction,
      tools: DESIGN_TOOLS,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const fallbackReply =
      execution.appliedChanges.length > 0
        ? execution.appliedChanges.map((c) => c.summaryEn).join('. ')
        : execution.errors[0] || 'No changes were applied.';

    res.json({
      reply: turn2.output_text?.trim() || fallbackReply,
      updatedConfig: execution.nextConfig,
      appliedChanges: execution.appliedChanges,
      didChange: execution.appliedChanges.length > 0,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
    console.error('[ai-design] Error:', message);
    res.status(502).json({
      error: `AI Design Assistant could not complete the request: ${message}`,
    });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scalenow Store Builder server listening on http://localhost:${PORT}`);
  });
}

startServer();
