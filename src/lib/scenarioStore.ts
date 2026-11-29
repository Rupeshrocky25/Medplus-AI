export interface SavedScenarioItem {
  id: string;
  module: 'optimizer' | 'futuresim' | 'supplyguard' | 'greencare';
  name: string;
  savedAt: string;
  summary: string;
  payload: Record<string, unknown>;
}

const STORAGE_KEY = 'medpulse_saved_scenarios_v1';

export function loadSavedScenarios(): SavedScenarioItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedScenarioItem[]) : [];
  } catch {
    return [];
  }
}

export function saveScenarioItem(item: Omit<SavedScenarioItem, 'id' | 'savedAt'>): SavedScenarioItem[] {
  const existing = loadSavedScenarios();
  const next: SavedScenarioItem = {
    ...item,
    id: `${item.module}-${Date.now()}`,
    savedAt: new Date().toISOString(),
  };
  const updated = [next, ...existing].slice(0, 40);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return updated;
}

export function deleteSavedScenario(id: string): SavedScenarioItem[] {
  const updated = loadSavedScenarios().filter((s) => s.id !== id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
  return updated;
}

export function clearAllSavedScenarios(): SavedScenarioItem[] {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return [];
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
