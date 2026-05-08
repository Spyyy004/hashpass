import fs from 'fs';
import path from 'path';

export interface SharedState {
  postTitle?: string;
  postUrl?: string;
  foremPostTitle?: string;
  foremPostUrl?: string;
}

const STATE_FILE = path.join(process.cwd(), 'results', 'runs', 'shared-state.json');

export function readSharedState(): SharedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      return JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as SharedState;
    }
  } catch {
    // corrupted file — return empty state
  }
  return {};
}

export function writeSharedState(updates: Partial<SharedState>): void {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const current = readSharedState();
  const next = { ...current, ...updates };
  fs.writeFileSync(STATE_FILE, JSON.stringify(next, null, 2));
}
