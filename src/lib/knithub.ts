/** Keep a stable link to the original chart, without a visitor's tracking parameters. */
export function normalizeKnithubUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const text = value.trim();
  if (!text || text.length > 2048 || /[\u0000-\u0020\\]/.test(text)) return;
  try {
    const url = new URL(text);
    if (url.origin !== 'https://knithub.nl' || url.username || url.password) return;
    const chart = /^\/charts\/([A-Za-z\d_-]+)\/?$/.exec(url.pathname);
    if (chart) return 'https://knithub.nl/charts/' + chart[1];
  } catch {
    // Incomplete addresses can be corrected in the source field.
  }
}
