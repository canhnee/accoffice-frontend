const INTERNAL_PREFIXES = ['/', '/account', '/admin', '/ai', '/documents', '/einvoice', '/library', '/signing', '/tax'] as const;

export function isInternalRoute(href?: string): href is string {
  if (!href || !href.startsWith('/') || href.startsWith('//')) return false;
  const pathname = href.split(/[?#]/)[0] || '/';
  return INTERNAL_PREFIXES.includes(pathname as (typeof INTERNAL_PREFIXES)[number]);
}
