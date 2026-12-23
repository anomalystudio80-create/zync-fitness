/** Default Coach chips when the model omits quick_replies. */
export function defaultQuickReplies(language: "en" | "es"): string[] {
  if (language === "es") {
    return ["Se ve bien, ¡vamos!", "Solo tengo 20 minutos", "Necesito un día de descanso"];
  }
  return ["Looks good, let's go", "I've only got 20 minutes", "I need a rest day"];
}
