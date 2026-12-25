'use client';

import { useEffect } from 'react';

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
const ATTRS = ['placeholder', 'aria-label', 'title'];
const GIVE_UP_MS = 10_000;

/** What each label said in English, so that changing the language does not need the page to load again. */
const texts = new WeakMap<Node, { from: string; to: string }>();
const attrs = new WeakMap<Element, Map<string, { from: string; to: string }>>();

/** React marks an element once it has taken over the HTML that came from the server. Changing a word before that would look like a fault to it. */
const taken = (el: Element | null) => el !== null && Object.keys(el).some((k) => k.startsWith('__reactFiber$'));

/**
 * Shows screen labels in Gujarati or Hindi. A label is swapped only when the whole of it is in the word list;
 * names, numbers, notes typed by staff and anything not in the list stay as they are.
 * Add data-keep-words to an element to leave everything inside it alone (patient names, for example). Inside such an element, data-words
 * marks a part that is a label after all ("Pick one" at the top of a list of names).
 */
export function ScreenWords({ lang, words }: { lang: 'en' | 'gu' | 'hi'; words: Record<string, string> }) {
  useEffect(() => {
    const swap = (text: string): string | null => {
      const core = text.trim().replace(/\s+/g, ' ');
      if (core.length < 2 || core.length > 90) return null;
      const to = words[core] ?? words[core.replace(/'/g, '’')] ?? words[core.replace(/’/g, "'")];
      return to ? text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_m, a: string, b: string) => `${a}${to}${b}`) : null;
    };
    const kept = (el: Element | null) => !el || SKIP.has(el.tagName) || (el.closest('[data-keep-words],[data-words]')?.hasAttribute('data-keep-words') ?? false);
    const waiting = new Map<Node, number>();
    const ready = (n: Node, el: Element | null) => {
      if (taken(el)) { waiting.delete(n); return true; }
      const since = waiting.get(n) ?? Date.now(); waiting.set(n, since);
      if (Date.now() - since < GIVE_UP_MS) return false;
      waiting.delete(n); return true;
    };

    const textNode = (n: Node) => {
      if (!n.nodeValue || kept(n.parentElement)) return;
      const was = texts.get(n); const english = was && was.to === n.nodeValue ? was.from : n.nodeValue;
      const to = swap(english) ?? english;
      if (to === n.nodeValue || !ready(n, n.parentElement)) return;
      if (to === english) texts.delete(n); else texts.set(n, { from: english, to });
      n.nodeValue = to;
    };
    const element = (el: Element) => {
      if (kept(el)) return;
      for (const a of ATTRS) {
        const v = el.getAttribute(a);
        if (!v) continue;
        const was = attrs.get(el)?.get(a); const english = was && was.to === v ? was.from : v;
        const to = swap(english) ?? english;
        if (to === v || !ready(el, el)) continue;
        const all = attrs.get(el) ?? new Map<string, { from: string; to: string }>(); attrs.set(el, all);
        if (to === english) all.delete(a); else all.set(a, { from: english, to });
        el.setAttribute(a, to);
      }
    };
    const one = (n: Node) => { if (n.nodeType === Node.TEXT_NODE) textNode(n); else if (n.nodeType === Node.ELEMENT_NODE) element(n as Element); };
    const walk = (root: Node) => {
      one(root);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = it.nextNode(); n; n = it.nextNode()) one(n);
    };

    document.documentElement.lang = lang;
    walk(document.body);
    const again = window.setInterval(() => { for (const n of Array.from(waiting.keys())) { if (n.isConnected) one(n); else waiting.delete(n); } }, 80);
    const watcher = new MutationObserver((changes) => {
      for (const c of changes) {
        if (c.type === 'characterData') textNode(c.target);
        else if (c.type === 'attributes') element(c.target as Element);
        else c.addedNodes.forEach(walk);
      }
    });
    if (lang !== 'en') watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => { window.clearInterval(again); watcher.disconnect(); };
  }, [lang, words]);
  return null;
}
