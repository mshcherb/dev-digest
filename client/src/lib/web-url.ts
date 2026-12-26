/** A link from GitHub opens only when it is an http(s) URL (no `javascript:` or `data:`). */
export function isWebUrl(url: string | null | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url);
}
