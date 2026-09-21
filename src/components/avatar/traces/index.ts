import type { BiologicalSex } from "@/types/database";

import female from "./female.json";
import male from "./male.json";
import type { AnatomyTrace } from "./types";

export function traceForSex(sex: BiologicalSex | null | undefined): AnatomyTrace {
  return (sex === "female" ? female : male) as AnatomyTrace;
}
