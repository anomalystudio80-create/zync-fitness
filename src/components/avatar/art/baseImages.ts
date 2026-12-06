import femaleBackBacklight from "../../../../assets/body-map/backlit/female-back-backlight.png";
import femaleBackBody from "../../../../assets/body-map/backlit/female-back-body.png";
import femaleFrontBacklight from "../../../../assets/body-map/backlit/female-front-backlight.png";
import femaleFrontBody from "../../../../assets/body-map/backlit/female-front-body.png";
import maleBackBacklight from "../../../../assets/body-map/backlit/male-back-backlight.png";
import maleBackBody from "../../../../assets/body-map/backlit/male-back-body.png";
import maleFrontBacklight from "../../../../assets/body-map/backlit/male-front-backlight.png";
import maleFrontBody from "../../../../assets/body-map/backlit/male-front-body.png";

import type { BodyModel } from "@/components/avatar/art/index";

/** Native Metro asset id, or web packed `{ uri, width, height }`. */
type RasterAsset = number | { uri: string; width?: number; height?: number };

type FaceLayers = { body: RasterAsset; backlight: RasterAsset };

/** Pre-rendered charcoal body + soft orange backlight (720×1280). */
export const BODY_LAYERS: Record<BodyModel, Record<"front" | "back", FaceLayers>> = {
  male: {
    front: { body: maleFrontBody, backlight: maleFrontBacklight },
    back: { body: maleBackBody, backlight: maleBackBacklight },
  },
  female: {
    front: { body: femaleFrontBody, backlight: femaleFrontBacklight },
    back: { body: femaleBackBody, backlight: femaleBackBacklight },
  },
};

export function bodyLayers(model: BodyModel | null | undefined, facing: "front" | "back"): FaceLayers {
  return BODY_LAYERS[model === "female" ? "female" : "male"][facing];
}

/** @deprecated Use bodyLayers().body — kept for any leftover call sites. */
export function bodyBase(model: BodyModel | null | undefined, facing: "front" | "back"): number {
  return bodyLayers(model, facing).body;
}
