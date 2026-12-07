/** Offers text or bytes as a file download. The only place that touches the DOM for this. */
export function download(name: string, mime: string, content: string | Uint8Array): void {
  const blob = new Blob([content as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The Actions page of this repository, when the app is served from GitHub Pages
 * (`<owner>.github.io/<repo>/`). Anywhere else the repository is not known, so null.
 */
export function actionsUrl(
  page: { hostname: string; pathname: string },
  workflow: string,
): string | null {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(page.hostname);
  const repo = page.pathname.split('/').filter(Boolean)[0];
  if (!m || !repo) return null;
  return `https://github.com/${m[1]}/${repo}/actions/workflows/${workflow}`;
}
