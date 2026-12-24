import { cx } from './cx';

export type SparklineTone = 'accent' | 'secondary' | 'neutral';

export interface SparklineProps {
  values: readonly number[];
  label: string;
  tone?: SparklineTone;
  className?: string;
}

const VIEW_WIDTH = 160;
const VIEW_HEIGHT = 44;
const PAD_X = 4;
const PAD_Y = 5;

export function Sparkline({
  values,
  label,
  tone = 'accent',
  className,
}: SparklineProps) {
  if (values.length === 0) {
    return null;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const pointAt = (value: number, index: number): { x: number; y: number } => {
    const x =
      values.length === 1
        ? VIEW_WIDTH / 2
        : PAD_X + (index / (values.length - 1)) * (VIEW_WIDTH - PAD_X * 2);
    const y =
      span === 0
        ? VIEW_HEIGHT / 2
        : PAD_Y + (1 - (value - min) / span) * (VIEW_HEIGHT - PAD_Y * 2);
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
  };
  const points = values.map(pointAt);
  const last = points[points.length - 1];
  const pointString = points.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <svg
      className={cx('dd-sparkline', `dd-sparkline--${tone}`, className)}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      {points.length > 1 && (
        <polyline
          className="dd-sparkline__line"
          points={pointString}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
      <circle
        className="dd-sparkline__end-dot"
        cx={last.x}
        cy={last.y}
        r="3"
        fill="currentColor"
        stroke="var(--dd-surface)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
