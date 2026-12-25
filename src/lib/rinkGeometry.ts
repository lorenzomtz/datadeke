import { pathRound } from 'd3-path';

export const SHOT_MAP_RINK_VIEWBOX = {
  x: 0,
  y: -42.5,
  width: 100,
  height: 85,
} as const;

export const RINK_GEOMETRY = {
  halfWidth: 42.5,
  cornerRadius: 28,
  blueLineX: 25,
  goalLineX: 89,
  faceoffX: 69,
  faceoffY: 22,
  faceoffRadius: 15,
  centerCircleRadius: 15,
  creaseHalfWidth: 4,
  creaseSideDepth: 4.5,
  creaseRadius: 6,
  trapezoidGoalLineHalfWidth: 11,
  trapezoidEndHalfWidth: 14,
  netDepth: 4,
  netHalfWidth: 3,
  hashMarkLength: 2,
  hashMarkGap: 5 + 7 / 12,
  attackArrowStartX: 30,
  attackArrowEndX: 46,
  attackArrowY: -37,
  attackArrowHeadHalfHeight: 2.5,
  attackArrowHeadLength: 4.5,
  attackArrowLabelOffsetY: 1.6,
} as const;

export interface OffensiveZoneRinkPaths {
  boards: string;
  centerLine: string;
  blueLine: string;
  goalLine: string;
  centerCircle: string;
  faceoffCircles: readonly [string, string];
  faceoffDots: readonly [string, string];
  faceoffHashes: readonly string[];
  crease: string;
  net: string;
  trapezoid: readonly [string, string];
  attackArrow: string;
  offensiveZone: string;
}

function segment(x1: number, y1: number, x2: number, y2: number): string {
  const pen = pathRound(2);
  pen.moveTo(x1, y1);
  pen.lineTo(x2, y2);
  return pen.toString();
}

function circle(cx: number, cy: number, radius: number): string {
  const pen = pathRound(2);
  pen.moveTo(cx + radius, cy);
  pen.arc(cx, cy, radius, 0, Math.PI * 2);
  pen.closePath();
  return pen.toString();
}

function roundedRect(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const pen = pathRound(2);
  pen.moveTo(x + radius, y);
  pen.lineTo(x + width - radius, y);
  pen.quadraticCurveTo(x + width, y, x + width, y + radius);
  pen.lineTo(x + width, y + height - radius);
  pen.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  pen.lineTo(x + radius, y + height);
  pen.quadraticCurveTo(x, y + height, x, y + height - radius);
  pen.lineTo(x, y + radius);
  pen.quadraticCurveTo(x, y, x + radius, y);
  pen.closePath();
  return pen.toString();
}

function buildRinkPaths(): OffensiveZoneRinkPaths {
  const {
    halfWidth,
    cornerRadius,
    blueLineX,
    goalLineX,
    faceoffX,
    faceoffY,
    faceoffRadius,
    centerCircleRadius,
    creaseHalfWidth,
    creaseSideDepth,
    creaseRadius,
    trapezoidGoalLineHalfWidth,
    trapezoidEndHalfWidth,
    netDepth,
    netHalfWidth,
    hashMarkLength,
    hashMarkGap,
    attackArrowStartX,
    attackArrowEndX,
    attackArrowY,
    attackArrowHeadHalfHeight,
    attackArrowHeadLength,
  } = RINK_GEOMETRY;

  const cornerStartX = SHOT_MAP_RINK_VIEWBOX.width - cornerRadius;
  const cornerEndY = halfWidth - cornerRadius;
  const boardsPen = pathRound(2);
  boardsPen.moveTo(0, -halfWidth);
  boardsPen.lineTo(cornerStartX, -halfWidth);
  boardsPen.arc(cornerStartX, -cornerEndY, cornerRadius, -Math.PI / 2, 0);
  boardsPen.lineTo(SHOT_MAP_RINK_VIEWBOX.width, cornerEndY);
  boardsPen.arc(
    cornerStartX,
    cornerEndY,
    cornerRadius,
    0,
    Math.PI / 2,
  );
  boardsPen.lineTo(0, halfWidth);
  boardsPen.closePath();

  const centerCirclePen = pathRound(2);
  centerCirclePen.moveTo(0, -centerCircleRadius);
  centerCirclePen.arc(0, 0, centerCircleRadius, -Math.PI / 2, Math.PI / 2);

  const creaseX = goalLineX - creaseSideDepth;
  const creaseArcCenterX =
    creaseX + Math.sqrt(creaseRadius ** 2 - creaseHalfWidth ** 2);
  const creaseArcStart = Math.atan2(-creaseHalfWidth, creaseX - creaseArcCenterX);
  const creaseArcEnd = Math.atan2(creaseHalfWidth, creaseX - creaseArcCenterX);
  const creasePen = pathRound(2);
  creasePen.moveTo(goalLineX, -creaseHalfWidth);
  creasePen.arc(
    creaseArcCenterX,
    0,
    creaseRadius,
    creaseArcStart,
    creaseArcEnd,
    true,
  );
  creasePen.lineTo(goalLineX, creaseHalfWidth);
  creasePen.closePath();

  const hashMarkOffset = hashMarkGap / 2;
  const hashOffsets = [
    [-hashMarkOffset - hashMarkLength, -hashMarkOffset],
    [hashMarkOffset, hashMarkOffset + hashMarkLength],
  ] as const;
  const faceoffHashes: string[] = [];
  for (const centerY of [-faceoffY, faceoffY]) {
    for (const hashX of [faceoffX - faceoffRadius, faceoffX + faceoffRadius]) {
      for (const [startOffset, endOffset] of hashOffsets) {
        faceoffHashes.push(
          segment(hashX, centerY + startOffset, hashX, centerY + endOffset),
        );
      }
    }
  }

  const attackArrowPen = pathRound(2);
  attackArrowPen.moveTo(attackArrowStartX, attackArrowY);
  attackArrowPen.lineTo(attackArrowEndX, attackArrowY);
  attackArrowPen.moveTo(
    attackArrowEndX - attackArrowHeadLength,
    attackArrowY - attackArrowHeadHalfHeight,
  );
  attackArrowPen.lineTo(attackArrowEndX, attackArrowY);
  attackArrowPen.lineTo(
    attackArrowEndX - attackArrowHeadLength,
    attackArrowY + attackArrowHeadHalfHeight,
  );

  const offensiveZonePen = pathRound(2);
  offensiveZonePen.moveTo(blueLineX, -halfWidth);
  offensiveZonePen.lineTo(cornerStartX, -halfWidth);
  offensiveZonePen.arc(cornerStartX, -cornerEndY, cornerRadius, -Math.PI / 2, 0);
  offensiveZonePen.lineTo(SHOT_MAP_RINK_VIEWBOX.width, cornerEndY);
  offensiveZonePen.arc(cornerStartX, cornerEndY, cornerRadius, 0, Math.PI / 2);
  offensiveZonePen.lineTo(blueLineX, halfWidth);
  offensiveZonePen.closePath();

  return {
    boards: boardsPen.toString(),
    centerLine: segment(0, -halfWidth, 0, halfWidth),
    blueLine: segment(blueLineX, -halfWidth, blueLineX, halfWidth),
    goalLine: segment(goalLineX, -halfWidth, goalLineX, halfWidth),
    centerCircle: centerCirclePen.toString(),
    faceoffCircles: [
      circle(faceoffX, -faceoffY, faceoffRadius),
      circle(faceoffX, faceoffY, faceoffRadius),
    ],
    faceoffDots: [circle(faceoffX, -faceoffY, 1), circle(faceoffX, faceoffY, 1)],
    faceoffHashes,
    crease: creasePen.toString(),
    net: roundedRect(
      goalLineX,
      -netHalfWidth,
      netDepth,
      netHalfWidth * 2,
      0.8,
    ),
    trapezoid: [
      segment(
        goalLineX,
        -trapezoidGoalLineHalfWidth,
        SHOT_MAP_RINK_VIEWBOX.width,
        -trapezoidEndHalfWidth,
      ),
      segment(
        goalLineX,
        trapezoidGoalLineHalfWidth,
        SHOT_MAP_RINK_VIEWBOX.width,
        trapezoidEndHalfWidth,
      ),
    ],
    attackArrow: attackArrowPen.toString(),
    offensiveZone: offensiveZonePen.toString(),
  };
}

export const OFFENSIVE_ZONE_RINK: OffensiveZoneRinkPaths = buildRinkPaths();
