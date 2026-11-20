export function resolveSupabaseKey(legacyValue: string | undefined, keyMapValue: string | undefined) {
  if (legacyValue) return legacyValue;
  if (!keyMapValue) return undefined;
  try {
    const keys = JSON.parse(keyMapValue) as Record<string, unknown>;
    return typeof keys.default === 'string' ? keys.default : undefined;
  } catch {
    return undefined;
  }
}
