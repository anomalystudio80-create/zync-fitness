import type { ArtPiece, FaceArt } from "@/components/avatar/art/types";
import { BODY_GLASS, heatOutline, heatPaint } from "@/lib/heat";
import type { MuscleGroup } from "@/lib/muscles";
import { ZYNC } from "@/lib/theme";

/**
 * Hybrid art uses the raster's own pixel grid (720×1280). No pad — the Image
 * and the SVG overlay must share one coordinate system.
 */
export const ART_PAD = { x: 0, top: 0, bottom: 0 } as const;

export function artViewBox(face: FaceArt): { x: number; y: number; width: number; height: number } {
  return {
    x: -ART_PAD.x,
    y: -ART_PAD.top,
    width: face.width + ART_PAD.x * 2,
    height: face.height + ART_PAD.top + ART_PAD.bottom,
  };
}

/** Stroke widths in image units (720×1280 canvas). */
export const ART_STROKE = { rim: 2.4, outline: 2.2, fiber: 1.1, detail: 1.4, selected: 4 } as const;

type SvgOptions = {
  /** Fatigue per muscle id; anything missing is drawn recovered. */
  fatigue?: Partial<Record<MuscleGroup, number>>;
  targeted?: readonly MuscleGroup[];
  selected?: readonly MuscleGroup[];
  background?: boolean;
  title?: string;
  /** Hybrid export: masks only (raster base is separate). */
  hybrid?: boolean;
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
 * One face as a standalone SVG document. Hybrid exports are mask overlays
 * only; the raster base is composited in the app.
 */
export function faceToSvg(face: FaceArt, options: SvgOptions = {}): string {
  const box = artViewBox(face);
  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" width="${box.width}" height="${box.height}">`,
  );
  if (options.title) lines.push(`<title>${options.title}</title>`);
  if (options.background !== false) {
    lines.push(`<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${ZYNC.obsidian}"/>`);
  }
  if (!options.hybrid) {
    const floorY = face.bounds[3] + 4;
    lines.push(
      "<defs>",
      `<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">`,
      `<stop offset="0" stop-color="${BODY_GLASS.top}"/><stop offset="0.5" stop-color="${BODY_GLASS.mid}"/><stop offset="1" stop-color="${BODY_GLASS.bottom}"/>`,
      "</linearGradient>",
      "</defs>",
    );
    lines.push(`<ellipse cx="${face.width / 2}" cy="${floorY}" rx="${face.width * 0.3}" ry="12" fill="#000000" fill-opacity="0.45"/>`);
    lines.push(
      `<path id="body" d="${face.silhouette}" fill="url(#glass)" fill-opacity="0.94" stroke="${BODY_GLASS.rim}" stroke-opacity="0.85" stroke-width="${ART_STROKE.rim}" stroke-linejoin="round"/>`,
    );
  }
  lines.push(`<g id="muscles">`);
  for (const piece of face.pieces) lines.push(musclePath(piece, options));
  lines.push("</g>", "</svg>");
  return lines.join("\n");
}
