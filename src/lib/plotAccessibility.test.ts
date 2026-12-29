import { describe, expect, it } from 'vitest';
import { stripNestedPlotAriaLabels } from './plotAccessibility';

describe('stripNestedPlotAriaLabels', () => {
  it('keeps the root chart label while removing nested mark labels', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-label', 'Root chart label');
    svg.setAttribute('aria-description', 'Root chart description');
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('aria-label', 'line');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('aria-description', 'nested description');
    group.append(text);
    svg.append(group);

    const result = stripNestedPlotAriaLabels(svg);

    expect(result).toBe(svg);
    expect(svg.getAttribute('aria-label')).toBe('Root chart label');
    expect(svg.getAttribute('aria-description')).toBe('Root chart description');
    expect(group.hasAttribute('aria-label')).toBe(false);
    expect(text.hasAttribute('aria-description')).toBe(false);
  });
});
