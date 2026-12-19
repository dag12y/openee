/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import katex from 'katex';

export interface KatexMathProps {
  math: string;
  block?: boolean;
  className?: string;
}

export default function KatexMath({ math, block = false, className = '' }: KatexMathProps) {
  const renderedHtml = useMemo(() => {
    try {
      const normalizedMath = math.replace(/\\\\([a-zA-Z]+)/g, '\\$1');
      return katex.renderToString(normalizedMath, {
        displayMode: block,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return `<span class="text-rose-500 font-mono text-xs">${math}</span>`;
    }
  }, [math, block]);

  if (block) {
    return (
      <div
        className={`overflow-x-auto py-1 scrollbar-thin text-current ${className}`}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
    );
  }

  return (
    <span
      className={`inline-block text-current ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
    />
  );
}
