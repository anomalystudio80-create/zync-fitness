import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { getLanguage } from "@/i18n";
import {
  MEAL_PHOTO_ACTION_HEADER,
  parseMealEstimate,
  resizeTarget,
  type MealEstimate,
} from "@/lib/fuel/mealScan";
import { classifyScanError, type ScanFailure } from "@/lib/fuel/photoFoods";
import { getSupabase, isSupabaseConfigured } from "@/services/supabase";

export type PhotoSource = "camera" | "library";

export type PickedPhoto = { uri: string; width: number; height: number };

/** Ask for the matching permission, then open the camera or the photo library. */
export async function pickMealPhoto(source: PhotoSource): Promise<PickedPhoto | "cancelled" | "denied"> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return "denied";
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: 1,
    exif: false,
    allowsEditing: false,
  };
  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset?.uri) return "cancelled";
  return { uri: asset.uri, width: asset.width, height: asset.height };
}

/** ≤768 px on the long side, JPEG q≈0.6 (~60–150 KB). EXIF/location is dropped by re-encoding. */
export async function compressMealPhoto(photo: PickedPhoto): Promise<string> {
  const context = ImageManipulator.manipulate(photo.uri);
  const target = resizeTarget(photo.width, photo.height);
  if (target) context.resize(target);
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG, base64: true });
  if (!saved.base64) throw new Error("Photo could not be encoded");
  return saved.base64;
}

export type MealScanResult =
  | { ok: true; estimate: MealEstimate; remaining: number; premium: boolean }
  | { ok: false; reason: ScanFailure };

/** Sends the compressed photo to zync-ai. No API keys on the device; auth is the user's session. */
export async function estimateMealPhoto(imageBase64: string): Promise<MealScanResult> {
  if (!isSupabaseConfigured) return { ok: false, reason: "unavailable" };
  try {
    const { data, error } = await getSupabase().functions.invoke("zync-ai", {
      headers: { [MEAL_PHOTO_ACTION_HEADER]: "mealPhoto" },
      body: { action: "mealPhoto", data: { image: imageBase64 }, language: getLanguage() },
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      const status = typeof context?.status === "number" ? context.status : null;
      let code: unknown = null;
      try {
        code = ((await context?.clone().json()) as { code?: unknown } | undefined)?.code ?? null;
      } catch {
        code = null;
      }
      return { ok: false, reason: classifyScanError(status, code) };
    }
    const record = (data ?? {}) as { estimate?: unknown; remaining?: unknown; premium?: unknown };
    const estimate = parseMealEstimate(record.estimate);
    if (!estimate) return { ok: false, reason: "no-food" };
    return {
      ok: true,
      estimate,
      remaining: typeof record.remaining === "number" ? record.remaining : 0,
      premium: record.premium === true,
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
