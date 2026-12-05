import femaleBack from "@/assets/body-map/female-back.jpg";
import femaleFront from "@/assets/body-map/female-front.jpg";
import maleBack from "@/assets/body-map/male-back.jpg";
import maleFront from "@/assets/body-map/male-front.jpg";

import type { BodyModel } from "@/components/avatar/art/index";

/** Raster smoky-glass bases under the SVG muscle masks (720×1280). */
export const BODY_BASE: Record<BodyModel, Record<"front" | "back", number>> = {
  male: { front: maleFront, back: maleBack },
  female: { front: femaleFront, back: femaleBack },
};

export function bodyBase(model: BodyModel | null | undefined, facing: "front" | "back"): number {
  return BODY_BASE[model === "female" ? "female" : "male"][facing];
}
