/**
 * Observable Plot labels nested marks with `aria-label` on plain `<g>` elements,
 * which is prohibited unless the element has a valid role. Each chart already
 * exposes one accessible image role, label, and description on the root SVG,
 * so remove the redundant nested labels after rendering.
 */
export function stripNestedPlotAriaLabels(element: SVGSVGElement): SVGSVGElement {
  for (const node of element.querySelectorAll('[aria-label], [aria-description]')) {
    node.removeAttribute('aria-label');
    node.removeAttribute('aria-description');
  }
  return element;
}
