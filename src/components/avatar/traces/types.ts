import type { MuscleGroup } from "@/lib/muscles";

export type TraceKind = "body" | "shade" | "detail";

export type TraceGradientStop = {
  offset: string;
  color: string;
  opacity: string;
};

export type TraceGradient = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: TraceGradientStop[];
};

export type TracePath = {
  d: string;
  fill: string;
  kind: TraceKind;
  muscle?: MuscleGroup;
};

export type AnatomyTrace = {
  viewBoxFront: string;
  viewBoxBack: string;
  gradients: TraceGradient[];
  front: TracePath[];
  back: TracePath[];
};
