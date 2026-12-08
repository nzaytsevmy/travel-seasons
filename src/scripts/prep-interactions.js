// Session parameters use the site's consented counter. No input values are sent.
export function recordPrepInteraction(action, value = 1) {
  if (!window.__analyticsEnabled || typeof window.ym !== 'function') return false;
  try {
    if (window.localStorage.getItem('tt_consent') !== 'granted') return false;
  } catch {
    return false;
  }
  window.ym(95832375, 'params', { travel_prep: { [action]: value } });
  return true;
}

export function recordPrepRouteClick(event) {
  if (!event.isTrusted || event.defaultPrevented || (event.type === 'auxclick' && event.button !== 1)) return false;

  const link = event.target?.closest?.('a[href]');
  if (!link) return false;

  const inlineTarget = link.closest('[data-prep-inline-target]')?.dataset.prepInlineTarget;
  const placement = link.dataset.prepRoute || (inlineTarget === link.getAttribute('href') ? 'blog_inline' : null);
  if (!placement) return false;

  const { origin, pathname } = window.location;
  if (link.origin !== origin || link.pathname === pathname) return false;

  return recordPrepInteraction('route_link', { [pathname]: { [placement]: { [link.pathname]: 1 } } });
}
