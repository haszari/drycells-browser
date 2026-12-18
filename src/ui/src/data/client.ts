import type { CategoryConfig, CategoryConfigInput, Drycell, DrycellIndexItem } from './types';

async function j<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

export async function fetchIndex(): Promise<{ items: DrycellIndexItem[] }> {
  return j(await fetch('/api/drycells'));
}

export async function fetchDrycell(id: string): Promise<Drycell> {
  return j(await fetch(`/api/drycells/${id}`));
}

export async function saveDrycell(id: string, drycell: Drycell): Promise<Drycell> {
  return j(
    await fetch(`/api/drycells/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(drycell),
    })
  );
}

export async function fetchConfig(): Promise<CategoryConfig> {
  return j(await fetch('/api/config'));
}

export async function saveConfig(config: CategoryConfigInput): Promise<CategoryConfig> {
  return j(
    await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    })
  );
}

export function audioUrl(id: string): string {
  return `/api/drycells/${id}/audio`;
}
