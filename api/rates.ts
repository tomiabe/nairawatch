import type { VercelRequest, VercelResponse } from '@vercel/node';
import worker from '../worker/index';
import type { Env } from '../worker/index';

// Keep the optional Vercel endpoint on the same rate and AI logic as the Worker.
// History requires the Cloudflare Worker and its KV binding.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const env: Env = {
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    MANSA_API_KEY: process.env.MANSA_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    GROQ_MODELS: process.env.GROQ_MODELS,
    GEMINI_MODELS: process.env.GEMINI_MODELS,
    OPENROUTER_MODELS: process.env.OPENROUTER_MODELS,
    OPENROUTER_SITE_URL: process.env.OPENROUTER_SITE_URL,
    OPENROUTER_APP_NAME: process.env.OPENROUTER_APP_NAME,
  };
  const request = new Request('https://nairawatch.local/api/rates', { method: req.method || 'GET' });
  const response = await worker.fetch(request, env);
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.status(response.status).send(await response.text());
}
