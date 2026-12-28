import { useCallback, useEffect, useRef, useState } from 'react';

const DEFAULT_CHART_WIDTH = 720;

export function useChartWidth() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(DEFAULT_CHART_WIDTH);
  const setContainerRef = useCallback((element: HTMLDivElement | null) => {
    containerRef.current = element;
    setNode((current) => (current === element ? current : element));
  }, []);

  useEffect(() => {
    if (!node) {
      return;
    }
    const measure = () => {
      const next = node.clientWidth;
      if (next > 0) {
        setWidth(next);
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [node]);

  return { containerRef, setContainerRef, width } as const;
}
