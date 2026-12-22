/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import mathCss from '../math.css?raw';
import fontsCss from '../fonts.css?inline';

/** @font-face do osobnego dokumentu wydruku: adresy plików czcionek muszą być bezwzględne */
const printFonts = (): string => fontsCss.replace(/url\((['"]?)([^)'"]+)\1\)/g, (_m, q: string, u: string) => `url(${q}${new URL(u, document.baseURI).href}${q})`);

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Dokument HTML do wydrukowania: jedna strona o wymiarach arkusza; `inner` to wyrenderowana zawartość strony. */
export function sheetToHtml(title: string, page: { width: number; height: number }, inner: string, pages = 1, pitch = page.height): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>${printFonts()}
${mathCss}
@page{margin:0;size:${page.width}px ${page.height}px}html,body{margin:0;background:#fff}
.page{position:relative;width:${page.width}px;height:${page.height}px;overflow:hidden;break-after:page}.page:last-child{break-after:auto}.page>.sheet{position:absolute;left:0}
.mreg{border-color:transparent!important;background:none!important}</style></head>
<body>${Array.from({ length: pages }, (_, k) => `<div class="page"><div class="sheet" style="top:${-k * pitch}px">${inner}</div></div>`).join('')}</body></html>`;
}
