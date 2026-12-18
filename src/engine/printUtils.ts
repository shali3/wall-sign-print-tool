/**
 * Inject an exact @page millimeter size rule right before invoking window.print()
 * so browsers paginate at true 1:1 A4 or A3 dimensions with zero default margin scaling.
 */
export function applyDynamicPrintPageSize(widthMm: number, heightMm: number): void {
  const id = 'dynamic-print-page-style'
  let styleEl = document.getElementById(id) as HTMLStyleElement | null
  if (!styleEl) {
    styleEl = document.createElement('style')
    styleEl.id = id
    document.head.appendChild(styleEl)
  }
  styleEl.textContent = `@media print { @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; } }`
}
