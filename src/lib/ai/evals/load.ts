import { promises as fs } from 'fs';
import path from 'path';
import type { EvalFile } from './types';

const EVAL_DIR = path.join(process.cwd(), 'prompts', 'evals');

export async function listEvalFiles(): Promise<string[]> {
  try {
    const entries = await fs.readdir(EVAL_DIR);
    return entries.filter((f) => f.endsWith('.json')).map((f) => path.join(EVAL_DIR, f));
  } catch {
    return [];
  }
}

export async function loadEvalFile(absPath: string): Promise<EvalFile> {
  const raw = await fs.readFile(absPath, 'utf8');
  return JSON.parse(raw) as EvalFile;
}
