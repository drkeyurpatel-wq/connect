'use client';

import { useEffect } from 'react';

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'aria-label', 'title'];

/**
 * Shows screen labels in Gujarati or Hindi. A label is swapped only when the whole of it is in the word list;
 * names, numbers, notes typed by staff and anything not in the list stay as they are.
 * Add data-keep-words to an element to leave everything inside it alone (patient names, for example).
 */
export function ScreenWords({ lang, words }: { lang: 'gu' | 'hi'; words: Record<string, string> }) {
  useEffect(() => {
    const swap = (text: string): string | null => {
      const core = text.trim().replace(/\s+/g, ' ');
      if (core.length < 2 || core.length > 90) return null;
      const to = words[core] ?? words[core.replace(/'/g, '’')] ?? words[core.replace(/’/g, "'")];
      if (!to) return null;
      return text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a: string, b: string) => `${a}${to}${b}`);
    };
    const kept = (el: Element | null) => !el || SKIP.has(el.tagName) || el.closest('[data-keep-words]') !== null;
    const textNode = (n: Node) => {
      if (!n.nodeValue || kept(n.parentElement)) return;
      const to = swap(n.nodeValue);
      if (to !== null && to !== n.nodeValue) n.nodeValue = to;
    };
    const element = (el: Element) => {
      if (kept(el)) return;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (v) { const to = swap(v); if (to !== null && to !== v) el.setAttribute(a, to); }
      }
    };
    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) { textNode(root); return; }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      element(root as Element);
      const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = it.nextNode(); n; n = it.nextNode()) { if (n.nodeType === Node.TEXT_NODE) textNode(n); else element(n as Element); }
    };
    document.documentElement.lang = lang;
    walk(document.body);
    const watcher = new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'characterData') textNode(c.target);
        else if (c.type === 'attributes') element(c.target as Element);
        else c.addedNodes.forEach(walk);
      }
    });
    watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => watcher.disconnect();
  }, [lang, words]);
  return null;
}
