import { OFFENSIVE_ZONE_RINK, RINK_GEOMETRY } from '../lib/rinkGeometry';

export interface ShotRinkBaseProps {
  clipId?: string;
  offensiveZoneClipId?: string;
  showHashes?: boolean;
  showAttackCue?: boolean;
}

export default function ShotRinkBase({
  clipId,
  offensiveZoneClipId,
  showHashes = false,
  showAttackCue = false,
}: ShotRinkBaseProps) {
  const rink = OFFENSIVE_ZONE_RINK;
  return (
    <>
      {(clipId || offensiveZoneClipId) && (
        <defs>
          {clipId && (
            <clipPath id={clipId}>
              <path d={rink.boards} />
            </clipPath>
          )}
          {offensiveZoneClipId && (
            <clipPath id={offensiveZoneClipId}>
              <path d={rink.offensiveZone} />
            </clipPath>
          )}
        </defs>
      )}
      <path className="shot-map__boards" d={rink.boards} />
      <path className="shot-map__center-line" d={rink.centerLine} />
      <path className="shot-map__blue-line" d={rink.blueLine} />
      <path className="shot-map__goal-line" d={rink.goalLine} />
      <path className="shot-map__center-circle" d={rink.centerCircle} />
      <path className="shot-map__faceoff-circle" d={rink.faceoffCircles[0]} />
      <path className="shot-map__faceoff-circle" d={rink.faceoffCircles[1]} />
      <path className="shot-map__faceoff-dot" d={rink.faceoffDots[0]} />
      <path className="shot-map__faceoff-dot" d={rink.faceoffDots[1]} />
      {showHashes &&
        rink.faceoffHashes.map((path, index) => (
          <path className="shot-map__hash-mark" d={path} key={`hash-${index}`} />
        ))}
      <path className="shot-map__crease" d={rink.crease} />
      <path className="shot-map__net" d={rink.net} />
      <path className="shot-map__trapezoid" d={rink.trapezoid[0]} />
      <path className="shot-map__trapezoid" d={rink.trapezoid[1]} />
      {showAttackCue && (
        <g className="shot-map__attack-cue">
          <path className="shot-map__attack-arrow" d={rink.attackArrow} />
          <text
            className="shot-map__attack-label"
            x={RINK_GEOMETRY.attackArrowStartX}
            y={RINK_GEOMETRY.attackArrowY - RINK_GEOMETRY.attackArrowLabelOffsetY}
          >
            Attack
          </text>
        </g>
      )}
    </>
  );
}
