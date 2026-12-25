'use client';

import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * next/link without background pre-loading. Every staff screen reads live patient data, so pre-loading the screens a page
 * links to ran their database work again and again (a list of 20 patients loaded 20 more screens). A screen now loads only
 * when it is opened; the top progress bar shows the tap at once.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
