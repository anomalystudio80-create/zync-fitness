import type { ArtPiece, FaceArt } from "@/components/avatar/art/types";
import { BODY_GLASS, heatOutline, heatPaint } from "@/lib/heat";
import type { MuscleGroup } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";

/** Room around the figure for the rim glow and the floor shadow. */
export const ART_PAD = { x: 22, top: 12, bottom: 30 } as const;

export function artViewBox(face: FaceArt): { x: number; y: number; width: number; height: number } {
  return {
    x: -ART_PAD.x,
    y: -ART_PAD.top,
    width: face.width + ART_PAD.x * 2,
    height: face.height + ART_PAD.top + ART_PAD.bottom,
  };
}

/** Stroke widths in canvas units, shared by the app renderer and the export. */
export const ART_STROKE = { rim: 1.8, outline: 1.7, fiber: 0.9, detail: 1.1, selected: 3 } as const;

type SvgOptions = {
  /** Fatigue per muscle id; anything missing is drawn recovered. */
  fatigue?: Partial<Record<MuscleGroup, number>>;
  targeted?: readonly MuscleGroup[];
  selected?: readonly MuscleGroup[];
  background?: boolean;
  title?: string;
};

function musclePath(piece: ArtPiece, options: SvgOptions): string {
  const fatigue = options.fatigue?.[piece.muscle] ?? 0;
  const pinned = options.targeted?.includes(piece.muscle) ?? false;
  const selected = options.selected?.includes(piece.muscle) ?? false;
  const fill = heatPaint(fatigue, pinned);
  const outline = heatOutline(fatigue);
  const stroke = selected ? "#FFFFFF" : pinned ? BODY_GLASS.cyan : outline.color;
  const strokeOpacity = selected || pinned ? 1 : outline.opacity;
  return (
    `<path id="${piece.id}" data-muscle="${piece.muscle}" d="${piece.d}" fill="${fill.color}" ` +
    `fill-opacity="${fill.opacity.toFixed(2)}" stroke="${stroke}" stroke-opacity="${strokeOpacity.toFixed(2)}" ` +
    `stroke-width="${selected ? ART_STROKE.selected : ART_STROKE.outline}" stroke-linejoin="round"/>`
  );
}

/**
 * One face as a standalone SVG document: glass body, every muscle as its own
 * closed path with a stable id, fiber striations and anatomy lines.
 */
export function faceToSvg(face: FaceArt, options: SvgOptions = {}): string {
  const box = artViewBox(face);
  const floorY = face.bounds[3] + 4;
  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" width="${box.width}" height="${box.height}">`,
  );
  if (options.title) lines.push(`<title>${options.title}</title>`);
  lines.push(
    "<defs>",
    `<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="${BODY_GLASS.top}"/><stop offset="0.5" stop-color="${BODY_GLASS.mid}"/><stop offset="1" stop-color="${BODY_GLASS.bottom}"/>`,
    "</linearGradient>",
    `<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.26"/><stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.26"/>`,
    "</linearGradient>",
    `<radialGradient id="floor" cx="0.5" cy="0.5" r="0.5">`,
    `<stop offset="0" stop-color="#000000" stop-opacity="0.6"/><stop offset="1" stop-color="#000000" stop-opacity="0"/>`,
    "</radialGradient>",
    "</defs>",
  );
  if (options.background !== false) {
    lines.push(`<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${ZYNC.obsidian}"/>`);
  }
  lines.push(`<ellipse cx="${face.width / 2}" cy="${floorY}" rx="${face.width * 0.3}" ry="12" fill="url(#floor)"/>`);
  lines.push(
    `<g id="rim-glow" fill="none" stroke="${BODY_GLASS.glow}" stroke-linejoin="round">`,
    `<path d="${face.silhouette}" stroke-width="16" stroke-opacity="0.05"/>`,
    `<path d="${face.silhouette}" stroke-width="9" stroke-opacity="0.08"/>`,
    `<path d="${face.silhouette}" stroke-width="4.5" stroke-opacity="0.16"/>`,
    "</g>",
  );
  lines.push(
    `<path id="body" d="${face.silhouette}" fill="url(#glass)" fill-opacity="0.94" stroke="${BODY_GLASS.rim}" stroke-opacity="0.85" stroke-width="${ART_STROKE.rim}" stroke-linejoin="round"/>`,
  );
  lines.push(
    `<path id="anatomy-lines" d="${face.details}" fill="none" stroke="${BODY_GLASS.line}" stroke-opacity="0.28" stroke-width="${ART_STROKE.detail}" stroke-linecap="round"/>`,
  );
  lines.push(`<g id="muscles">`);
  for (const piece of face.pieces) lines.push(musclePath(piece, options));
  lines.push("</g>");
  lines.push(`<g id="muscle-gloss" fill="url(#gloss)">`);
  for (const piece of face.pieces) lines.push(`<path d="${piece.d}"/>`);
  lines.push("</g>");
  lines.push(
    `<g id="fibers" fill="none" stroke="#FFFFFF" stroke-opacity="0.26" stroke-width="${ART_STROKE.fiber}" stroke-linecap="round">`,
  );
  for (const piece of face.pieces) lines.push(`<path id="${piece.id}-fibers" d="${piece.fibers}"/>`);
  lines.push("</g>", "</svg>");
  return lines.join("\n");
}
