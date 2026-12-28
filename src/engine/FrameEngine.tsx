import { getEntity } from './entityRegister';
import { useFrame } from '@react-three/fiber';
import { Vector3, Quaternion, Matrix4 } from 'three';
import { useRef } from 'react';
import { getActions } from './actionRegister';
import { useRapier } from '@react-three/rapier';

export default function FrameEngine() {
  const DRIVE_SPEED = 3;
  const TURN_SPEED = -1;
  const GROUND_RAY_LENGTH = 3;
  const GROUND_SAMPLE_OFFSET = 0.5;
  const MIN_WALKABLE_NORMAL_Y = 0.68;
  const SLOPE_TILT_RESPONSE = 8;
  const { rapier, world } = useRapier();
  const bodyWorldRotation = useRef(new Quaternion());
  const wheelXRotation = useRef(0);

  useFrame((_, delta) => {
    const actions = getActions();
    if (!actions) return;

    for (const [key, action] of actions) {
      const entity = getEntity(key);
      if (!entity) continue;
      const { base, body, wheel } = entity;
      const { angvel, linvel } = action;

      if (!base) continue;

      const rotation = base.rotation();
      const baseQuat = new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
      const lv = base.linvel();
      const position = base.translation();
      const getGroundSample = (x: number, z: number) => {
        const ray = new rapier.Ray({ x, y: position.y + 0.2, z }, { x: 0, y: -1, z: 0 });
        const hit = world.castRayAndGetNormal(ray, GROUND_RAY_LENGTH, true, undefined, undefined, undefined, base);
        if (!hit) return null;

        return {
          point: ray.pointAt(hit.timeOfImpact),
          normal: new Vector3(hit.normal.x, hit.normal.y, hit.normal.z).normalize(),
        };
      };

      const forward = new Vector3(0, 0, -1).applyQuaternion(baseQuat).setY(0).normalize();
      const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize();
      const centerSample = getGroundSample(position.x, position.z);
      const forwardSample = getGroundSample(
        position.x + forward.x * GROUND_SAMPLE_OFFSET,
        position.z + forward.z * GROUND_SAMPLE_OFFSET,
      );
      const backwardSample = getGroundSample(
        position.x - forward.x * GROUND_SAMPLE_OFFSET,
        position.z - forward.z * GROUND_SAMPLE_OFFSET,
      );
      const rightSample = getGroundSample(
        position.x + right.x * GROUND_SAMPLE_OFFSET,
        position.z + right.z * GROUND_SAMPLE_OFFSET,
      );
      const leftSample = getGroundSample(
        position.x - right.x * GROUND_SAMPLE_OFFSET,
        position.z - right.z * GROUND_SAMPLE_OFFSET,
      );

      let slopeAligned = false;
      let targetUp = new Vector3(0, 1, 0);

      if (centerSample && forwardSample && backwardSample && rightSample && leftSample) {
        const slopeForward = (forwardSample.point.y - backwardSample.point.y) / (2 * GROUND_SAMPLE_OFFSET);
        const slopeRight = (rightSample.point.y - leftSample.point.y) / (2 * GROUND_SAMPLE_OFFSET);
        const surfaceNormal = new Vector3(0, 1, 0)
          .addScaledVector(forward, -slopeForward)
          .addScaledVector(right, -slopeRight)
          .normalize();

        if (surfaceNormal.y >= MIN_WALKABLE_NORMAL_Y) {
          targetUp = surfaceNormal;
          slopeAligned = true;
        }
      } else if (centerSample && centerSample.normal.y >= MIN_WALKABLE_NORMAL_Y) {
        targetUp = centerSample.normal;
        slopeAligned = true;
      }

      const tiltBlend = 1 - Math.exp(-SLOPE_TILT_RESPONSE * delta);
      const bodyUp = new Vector3(0, 1, 0).applyQuaternion(baseQuat).lerp(targetUp, tiltBlend).normalize();
      const surfaceForward = new Vector3(0, 0, -1).applyQuaternion(baseQuat);
      surfaceForward.addScaledVector(targetUp, -surfaceForward.dot(targetUp)).normalize();
      surfaceForward.applyAxisAngle(targetUp, angvel * TURN_SPEED * delta);
      const bodyForward = surfaceForward.clone().addScaledVector(bodyUp, -surfaceForward.dot(bodyUp)).normalize();
      const targetRight = new Vector3().crossVectors(bodyForward, bodyUp).normalize();
      const targetBackward = new Vector3().crossVectors(targetRight, bodyUp).normalize();
      const targetRotation = new Quaternion().setFromRotationMatrix(
        new Matrix4().makeBasis(targetRight, bodyUp, targetBackward),
      );
      const driveDirection = surfaceForward;
      base.setAngvel({ x: 0, y: 0, z: 0 }, true);
      base.setRotation(targetRotation, true);
      const currentLinvel = new Vector3(lv.x, lv.y, lv.z).dot(driveDirection);

      base.setLinvel(
        {
          x: driveDirection.x * linvel * DRIVE_SPEED,
          y: slopeAligned && linvel !== 0 ? driveDirection.y * linvel * DRIVE_SPEED : lv.y,
          z: driveDirection.z * linvel * DRIVE_SPEED,
        },
        true,
      );

      if (wheel) {
        const RADIUS = 1.35 / 2;
        const rollDelta = (currentLinvel * delta) / RADIUS;
        wheelXRotation.current += rollDelta;
        const wheelQuat = new Quaternion().setFromAxisAngle(new Vector3(-1, 0, 0), wheelXRotation.current);
        wheel.quaternion.copy(wheelQuat);
      }

      if (body) {
        const RADIUS = 1.98 / 2;
        const rollDelta = (currentLinvel * delta) / RADIUS;
        const rollAxis = new Vector3().crossVectors(targetUp, driveDirection).normalize();
        bodyWorldRotation.current.premultiply(new Quaternion().setFromAxisAngle(rollAxis, rollDelta));
        body.quaternion.copy(targetRotation.clone().invert().multiply(bodyWorldRotation.current));
      }
    }
  });

  return null;
}
