/* Documented Acode UI APIs: acode.require('prompt' | 'alert' | 'confirm' |
 * 'fileBrowser'). Older builds exposed direct globals — keep them as
 * fallbacks so the plugin keeps working on both. */

type PromptFn = (
  message: string, defaultValue?: string, type?: string,
  options?: Record<string, unknown>,
) => Promise<string | number | null>;
type AlertFn = (title: string, message?: string, onhide?: () => void) => void;
type ConfirmFn = (title: string, message?: string, isHTML?: boolean) => Promise<boolean>;
type FileBrowserFn = (
  mode: 'file' | 'folder' | 'both', info: string,
) => Promise<{ type: string; url: string; name: string; filename?: string }>;

export interface PickedFile {
  url: string;
  name: string;
  filename?: string;
}

function loadDialogModule<T>(name: string): T | null {
  try { return (acode.require(name) as T) || null; }
  catch { return null; }
}

function globalAcode(): Record<string, unknown> | null {
  try { return (globalThis as unknown as { acode?: Record<string, unknown> }).acode || null; }
  catch { return null; }
}

export async function askPrompt(
  message: string, defaultValue = '', type = 'text',
): Promise<string | null> {
  const fn = loadDialogModule<PromptFn>('prompt')
    || (globalAcode()?.prompt as PromptFn | undefined);
  if (!fn) return null;
  try {
    const value = await fn(message, defaultValue, type);
    return value === null || value === undefined ? null : String(value);
  } catch { return null; }
}

/** Acode's `alert` renders `message` as HTML; escape plain text before passing it. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\r?\n/g, '<br>');
}

export function showAlert(title: string, message: string): void {
  const fn = loadDialogModule<AlertFn>('alert')
    || (globalAcode()?.alert as AlertFn | undefined);
  if (!fn) return;
  try { fn(title, escapeHtml(message)); } catch { /* dialog unavailable */ }
}

export async function askConfirm(title: string, message: string): Promise<boolean> {
  const fn = loadDialogModule<ConfirmFn>('confirm')
    || (globalAcode()?.confirm as ConfirmFn | undefined);
  if (!fn) {
    try { return typeof window.confirm === 'function' && window.confirm(`${title}\n${message}`); }
    catch { return false; }
  }
  try { return !!(await fn(title, message)); } catch { return false; }
}

export async function pickFile(mode: 'file' | 'folder', title: string): Promise<PickedFile | null> {
  const fn = loadDialogModule<FileBrowserFn>('fileBrowser')
    || (globalAcode()?.fileBrowser as FileBrowserFn | undefined);
  if (!fn) return null;
  try { return (await fn(mode, title)) as PickedFile | null; }
  catch { return null; } // cancelled
}
