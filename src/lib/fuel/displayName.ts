import { getLanguage } from "@/i18n";
import { localizedFoodName } from "@/lib/fuel/foodNames";
import { stripPhotoOrigin } from "@/lib/fuel/photoOrigin";

/** Food name in the current app language (catalog foods only; typed foods unchanged). */
export function foodDisplayName(stored: string): string {
  return localizedFoodName(stripPhotoOrigin(stored), getLanguage());
}
