import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';

if (!process.env.GEMINI_API_KEY) console.warn('WARNING: GEMINI_API_KEY is not set. AI features will fail; the UI still loads.');
// Fail before the host's function limit (60 s on Vercel) so the parent sees a friendly error, not a timeout page.
export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || 'missing', httpOptions: { timeout: 45000 } });
export const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
