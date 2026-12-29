import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(getGeminiClient()),
    });
  });

  app.post('/api/atlas', async (req, res) => {
    try {
      const body = req.body as {
        question?: unknown;
        financialSummary?: unknown;
        deterministicAnalysis?: unknown;
      };

      const question = typeof body?.question === 'string' ? body.question.trim().slice(0, 800) : '';
      if (!question) {
        res.status(400).json({ error: 'Please enter a question for ATLAS.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          code: 'AI_UNAVAILABLE',
          error: 'Gemini API key is not configured on the server. Using local ATLAS financial engine.',
        });
        return;
      }

      const summary =
        typeof body.financialSummary === 'object' && body.financialSummary !== null
          ? JSON.stringify(body.financialSummary).slice(0, 4500)
          : '{}';
      const deterministic =
        typeof body.deterministicAnalysis === 'string'
          ? body.deterministicAnalysis.slice(0, 1500)
          : '';

      const systemInstruction = [
        'You are ATLAS, the practical, calm, precision-minded personal finance assistant inside VAULT.',
        'Always rely strictly on the verified numeric calculations provided in the context. Never invent or guess balances.',
        'Show the key assumptions behind your answer clearly in concise paragraphs or short bullet points.',
        'Offer 2-3 actionable options the user can review. Never claim you have moved funds or altered accounts.',
        'Keep responses direct, calm, mature, and under 180 words.',
      ].join(' ');

      const prompt = [
        `User question: ${question}`,
        `Verified local calculation context: ${deterministic}`,
        `Minimal financial snapshot (amounts already formatted): ${summary}`,
      ].join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'ATLAS returned an empty response.' });
        return;
      }

      res.json({
        answer,
        source: 'gemini',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      res.status(502).json({
        code: 'UPSTREAM_ERROR',
        error: message,
      });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const htmlPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(htmlPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        next(e);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VAULT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
