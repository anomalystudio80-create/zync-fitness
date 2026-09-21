import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

import { growthScale, type BodyPart } from "@/components/avatar/anatomy";
import { FRAME_HEAT, muscleHeat } from "@/lib/heat";
import { ZYNC } from "@/lib/theme";
import type { MuscleGroup } from "@/lib/muscles";

type MuscleMeshProps = {
  part: BodyPart;
  fatigueLevel: number;
  growthLevel: number;
  targeted?: boolean;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
};

/**
 * A single body part. Fatigue drives colour and emissive glow, growth drives
 * scale, and both are eased in `useFrame` so a data refresh animates instead of
 * snapping.
 */
export function MuscleMesh({
  part,
  fatigueLevel,
  growthLevel,
  targeted = false,
  onSelectMuscle,
}: MuscleMeshProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useRef<THREE.MeshStandardMaterial>(null);

  const target = useMemo(
    () => (part.kind === "frame" ? FRAME_HEAT : muscleHeat(fatigueLevel)),
    [fatigueLevel, part.kind],
  );

  const targetScale = useMemo(() => {
    if (part.kind === "frame") return part.scale;
    const [gx, gy, gz] = growthScale(growthLevel);
    return [
      part.scale[0] * gx,
      part.scale[1] * gy,
      part.scale[2] * gz,
    ] as [number, number, number];
  }, [growthLevel, part]);

  const colorTarget = useMemo(() => new THREE.Color(target.color), [target.color]);
  const emissiveTarget = useMemo(
    () => new THREE.Color(target.emissive),
    [target.emissive],
  );

  useFrame((_state, delta) => {
    const ease = 1 - Math.exp(-4 * Math.min(delta, 0.1));

    const currentMaterial = material.current;
    if (currentMaterial) {
      currentMaterial.color.lerp(colorTarget, ease);
      currentMaterial.emissive.lerp(emissiveTarget, ease);
      currentMaterial.emissiveIntensity +=
        (target.emissiveIntensity - currentMaterial.emissiveIntensity) * ease;
    }

    const currentMesh = mesh.current;
    if (currentMesh) {
      currentMesh.scale.x += (targetScale[0] - currentMesh.scale.x) * ease;
      currentMesh.scale.y += (targetScale[1] - currentMesh.scale.y) * ease;
      currentMesh.scale.z += (targetScale[2] - currentMesh.scale.z) * ease;
    }
  });

  const selectable = part.kind === "muscle" && part.muscle && onSelectMuscle;

  return (
    <mesh
      ref={mesh}
      position={part.position}
      rotation={part.rotation ?? [0, 0, 0]}
      scale={part.scale}
      onClick={
        selectable
          ? (event) => {
              event.stopPropagation();
              if (part.muscle) onSelectMuscle?.(part.muscle);
            }
          : undefined
      }
    >
      <sphereGeometry args={[1, 28, 18]} />
      <meshStandardMaterial
        ref={material}
        color={target.color}
        emissive={target.emissive}
        emissiveIntensity={target.emissiveIntensity}
        metalness={part.kind === "frame" ? 0.55 : 0.22}
        roughness={part.kind === "frame" ? 0.38 : 0.45}
        toneMapped={false}
      />
      {targeted && part.kind === "muscle" ? (
        <mesh>
          <sphereGeometry args={[1.08, 16, 12]} />
          <meshBasicMaterial
            color={ZYNC.orange}
            wireframe
            transparent
            opacity={0.95}
          />
        </mesh>
      ) : null}
    </mesh>
  );
}
