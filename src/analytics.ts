// GoatCounter events. The page view itself comes from the count.js tag in index.html, which ignores
// localhost, so development doesn't count.
//
// This is one long page, so a page view says nothing about how far people get. Each event fires once
// per page load, with paths like "/stand-further-back/chapter-moon".

declare global {
  interface Window { goatcounter?: { count?: (o: { path: string; title?: string; event?: boolean }) => void } }
}

const fired = new Set<string>();

export function countOnce(name: string, title: string) {
  const count = window.goatcounter?.count;
  if (!count || fired.has(name)) return;
  fired.add(name);
  count({ path: `/stand-further-back/${name}`, title: `Stand Further Back: ${title}`, event: true });
}
