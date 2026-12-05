import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';

if (!process.env.GEMINI_API_KEY) console.warn('WARNING: GEMINI_API_KEY is not set. AI features will fail; the UI still loads.');
export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || 'missing' });
export const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
