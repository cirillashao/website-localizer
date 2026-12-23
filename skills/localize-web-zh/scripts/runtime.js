// Standalone function shared by the bookmark and Manifest V3 content script.
function localizeWebZh(site) {
  'use strict';
  if (location.origin !== site.origin || window.self !== window.top) return;
  const root = document.documentElement;
  const flag = 'data-localize-web-zh';
  if (!root || root.hasAttribute(flag)) return;
  const key = () => location.pathname + (site.hashRoutes ? location.hash : '');
  const pathExists = k => Object.prototype.hasOwnProperty.call(site.pages, k);
  if (!site.spa && !pathExists(key())) return;
  const deny = ['script','style','noscript','template','svg','math','pre','code','kbd','samp',
    'textarea','input','select','option','[contenteditable]','[role="textbox"]','[translate="no"]',
    '.ace_editor','.monaco-editor','.cm-editor','.CodeMirror','.sqlinput','.datatable',
    '[data-private]', ...site.exclude].join(',');
  try { root.matches(deny); } catch { return; }
  const blocked = el => el.isContentEditable || el.closest(deny);
  const norm = text => text.trim().replace(/\s+/g, ' ');
  const select = css => {
    try { return [...document.querySelectorAll(css)]; } catch { return []; }
  };
  const changed = new Map();
  const failures = new WeakMap();
  let current = null, page, queued = false, areas = [];
  const observer = new MutationObserver(schedule);
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; sync(true); });
  }
  function restore() {
    for (const [node, pair] of changed) {
      if (node.isConnected && node.parentElement === pair.parent &&
          !blocked(pair.parent) && node.data === pair.zh) node.data = pair.original;
    }
    changed.clear();
  }
  function apply() {
    for (const [css, from, to, mode] of page.rules) {
      const nodes = select(css);
      if (mode !== 'each' && nodes.length !== 1) continue;
      for (const el of nodes) {
        if (blocked(el)) continue;
        const candidates = [...el.childNodes].filter(n =>
          n.nodeType === 3 && norm(n.data) === norm(from));
        if (candidates.length !== 1) continue;
        const n = candidates[0];
        // A framework may repeatedly restore a managed label. Avoid a render loop.
        const now = Date.now(), last = failures.get(n);
        const count = last && now-last.time < 1500 ? last.count + 1 : 1;
        if (count > 5) continue;
        failures.set(n, {time: now, count});
        const original = n.data, zh = original.replace(original.trim(), () => to);
        if (site.spa) changed.set(n, {parent: el, original, zh});
        n.data = zh;
      }
    }
    for (const node of changed.keys()) if (!node.isConnected) changed.delete(node);
  }
  function sync(force) {
    const route = key();
    if (route !== current) {
      observer.disconnect();
      restore();
      current = route;
      page = pathExists(route) ? site.pages[route] : null;
      areas = [];
      force = true;
    }
    if (!page) return;
    const wanted = [...new Set(page.watch.flatMap(select))].filter(el => !blocked(el));
    if (wanted.length !== areas.length || wanted.some((el, i) => el !== areas[i])) {
      observer.disconnect();
      areas = wanted;
      for (const el of areas) observer.observe(el, {subtree:true, childList:true, characterData:true});
      force = true;
    }
    if (force) apply();
  }
  root.setAttribute(flag, site.version);
  sync(true);
  if (site.spa) {
    window.addEventListener('popstate', schedule);
    window.addEventListener('hashchange', schedule);
    // Catch pushState, replaceState and replaced roots without wrapping site functions.
    setInterval(() => { if (!document.hidden) sync(false); }, 700);
  } else if (page.watch.length) {
    setInterval(() => { if (!document.hidden) sync(false); }, 1200);
  }
}
