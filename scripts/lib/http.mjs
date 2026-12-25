export async function get(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'mycast (personal article reader)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}
