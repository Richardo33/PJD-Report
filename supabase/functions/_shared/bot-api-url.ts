export function normalizeBotApiBaseUrl(value: string): string {
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('BOT_API_BASE_URL harus berupa URL HTTPS tanpa kredensial atau query.');
  }

  const pathname = url.pathname
    .replace(/\/api\/v1\/?$/i, '')
    .replace(/\/+$/, '');
  url.pathname = `${pathname}/api/v1`;
  return url.toString().replace(/\/$/, '');
}
