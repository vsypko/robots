import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Points } from '@react-three/drei';
import { useRapier } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import useSettings from '../../context/useSettings';

type LidarProps = {
  maxDistance?: number;
  minDistance?: number;
  horizontal?: number;
  vertical?: number;
  horizontalFov?: number;
  verticalFov?: number;
};

export function LidarPoints({
  maxDistance = 30,
  minDistance = 0.5,
  horizontal = 160,
  vertical = 100,
  horizontalFov = 75,
  verticalFov = 45,
}: LidarProps) {
  const { rapier, world } = useRapier();
  const { selected, fpv } = useSettings();
  const pointsRef = useRef<THREE.Points>(null!);

  const totalPoints = horizontal * vertical;
  const positions = useMemo(() => new Float32Array(totalPoints * 3), [totalPoints]);
  const colors = useMemo(() => new Float32Array(totalPoints * 3), [totalPoints]);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const quaternion = useMemo(() => new THREE.Quaternion(), []);
  const pointColor = useMemo(() => new THREE.Color(), []);

  const halfFovRadHorizontal = THREE.MathUtils.degToRad(horizontalFov / 2);
  const halfFovRadVertical = THREE.MathUtils.degToRad(verticalFov / 2);
  const tanHalfFovHorizontal = Math.tan(halfFovRadHorizontal);
  const tanHalfFovVertical = Math.tan(halfFovRadVertical);

  useEffect(() => {
    if (!pointsRef.current) return;
    const geometry = pointsRef.current.geometry;
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }, [positions, colors]);

  useFrame(({ camera }) => {
    if (!pointsRef.current || !world || !rapier) return;

    const positionAttribute = pointsRef.current.geometry.attributes.position;
    const colorAttribute = pointsRef.current.geometry.attributes.color;

    if (!selected || !fpv) {
      pointsRef.current.geometry.setDrawRange(0, 0);
      return;
    }

    camera.getWorldPosition(origin);
    camera.getWorldQuaternion(quaternion);

    let idx = 0;

    for (let y = 0; y < vertical; y++) {
      for (let x = 0; x < horizontal; x++) {
        const u = (x / (horizontal - 1)) * 2 - 1;
        const v = (y / (vertical - 1)) * 2 - 1;

        const dir = new THREE.Vector3(u * tanHalfFovHorizontal, v * tanHalfFovVertical, -1).normalize();
        dir.applyQuaternion(quaternion);

        const ray = new rapier.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });

        const hit = world.castRay(ray, maxDistance, true);
        if (!hit) continue;

        const distance = hit.timeOfImpact;
        const p = ray.pointAt(distance);

        const distanceRatio = THREE.MathUtils.clamp(
          (distance - minDistance) / (maxDistance - minDistance),
          0,
          1,
        );
        const easedDistance = Math.pow(distanceRatio, 0.7);
        const hue = THREE.MathUtils.lerp(0.15, 0.67, easedDistance);
        const lightness = THREE.MathUtils.lerp(0.62, 0.08, easedDistance);
        pointColor.setHSL(hue, 0.95, lightness);
        positionAttribute.setXYZ(idx / 3, p.x, p.y, p.z);
        colorAttribute.setXYZ(idx / 3, pointColor.r, pointColor.g, pointColor.b);

        idx += 3;
      }
    }

    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
    pointsRef.current.geometry.setDrawRange(0, idx / 3);
  });

  return (
    <Points ref={pointsRef} positions={positions} stride={3} frustumCulled={false}>
      <pointsMaterial
        size={1}
        sizeAttenuation={false}
        vertexColors={true}
        depthWrite={false}
        color="white"
      />
    </Points>
  );
}
