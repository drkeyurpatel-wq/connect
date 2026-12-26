'use client';

import NextLink from 'next/link';
import type { ComponentProps } from 'react';
import { useMay } from './Rights';

/** A link that is an action of its own: a button, or a short coloured text. Names and rows of a list are not. */
const ACTION = /(^|\s)(bg-brand|bg-teal-[678]00|border-slate-300|text-teal-800|text-brand)(\s|$)/;

/**
 * next/link without background pre-loading. Every staff screen reads live patient data, so pre-loading the screens a page
 * links to ran their database work again and again (a list of 20 patients loaded 20 more screens). A screen now loads only
 * when it is opened; the top progress bar shows the tap at once.
 *
 * A screen the person's role cannot open is never offered: an action disappears, a name or a row stays as plain text.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  const may = useMay(); const href = typeof props.href === 'string' ? props.href : props.href.pathname ?? '';
  if (href.startsWith('/') && !may(href)) {
    if (ACTION.test(props.className ?? '')) return null;
    const words = (props as unknown as Record<string, unknown>)['data-keep-words'] as boolean | undefined;
    return <span className={props.className?.replace(/(^|\s)hover:\S+/g, '')} title={props.title} data-keep-words={words}>{props.children}</span>;
  }
  return <NextLink prefetch={false} {...props} />;
}
