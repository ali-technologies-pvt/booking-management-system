const STORAGE_KEY = 'business:branch';
let memory: string | null = null;

/** The branch picked in the switcher, read by the API client on every call (X-Branch). */
export const readPickedBranch = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return memory;
  }
};

export const writePickedBranch = (id: string | null) => {
  memory = id;
  try {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the pick lasts until the tab closes.
  }
};
