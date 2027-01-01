// Keep only a digest and request number. A lost HTTP response must not create a second job.
const pending = new Map<string, string>();

export function clearIntents() { pending.clear(); }

export async function sendIntent(session: string, destination: unknown, blocks: unknown) {
  const json = JSON.stringify([session, destination, blocks]);
  // HTTP previews on a LAN may not have SubtleCrypto. Keep their key in memory only.
  const hash = crypto.subtle && await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  const key = !hash ? json : 'console.send.' + Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  let id = pending.get(key);
  try {
    if (hash) id ??= sessionStorage.getItem(key) || undefined;
  } catch {}
  id ??= Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  pending.set(key, id);
  try {
    if (hash) sessionStorage.setItem(key, id);
  } catch {}
  return {
    requestId: id,
    resolved() {
      if (pending.get(key) === id) pending.delete(key);
      try {
        if (hash && sessionStorage.getItem(key) === id) sessionStorage.removeItem(key);
      } catch {}
    }
  };
}
