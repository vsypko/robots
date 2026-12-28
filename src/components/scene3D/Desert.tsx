import * as THREE from 'three';
import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import type { GLTF } from 'three-stdlib';
import { CoefficientCombineRule, CuboidCollider, MeshCollider, RigidBody } from '@react-three/rapier';

type GLTFResult = GLTF & {
  nodes: {
    Landscape: THREE.Mesh;
  };
};

export default function Model() {
  const { nodes } = useGLTF('/desert.glb') as unknown as GLTFResult;
  const geometry = useMemo(() => {
    const terrain = nodes.Landscape.geometry;
    const positions = terrain.getAttribute('position');
    if (!positions) {
      throw new Error('Desert terrain is missing its position attribute.');
    }

    terrain.computeBoundingBox();
    const bounds = terrain.boundingBox;
    if (!bounds) {
      throw new Error('Unable to calculate desert terrain bounds.');
    }

    const width = bounds.max.x - bounds.min.x;
    const depth = bounds.max.z - bounds.min.z;
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
      uv[i * 2] = (positions.getX(i) - bounds.min.x) / width;
      uv[i * 2 + 1] = (positions.getZ(i) - bounds.min.z) / depth;
    }
    terrain.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return terrain;
  }, [nodes.Landscape.geometry]);
  const sandTexture = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Unable to create the desert sand texture.');
    }

    const image = context.createImageData(size, size);
    let seed = 0x5a17;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const grain = ((seed / 0x100000000) * 16) - 8;
        const dunes = Math.sin((x / size) * Math.PI * 6 + Math.sin((y / size) * Math.PI * 2) * 0.7) * 4;
        const variation = grain + dunes;
        const pixel = (y * size + x) * 4;
        image.data[pixel] = 212 + variation;
        image.data[pixel + 1] = 190 + variation;
        image.data[pixel + 2] = 143 + variation;
        image.data[pixel + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(32, 32);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }, []);
  const mountainGeometry = useMemo(() => {
    const path: THREE.Vector2[] = [];
    const addLine = (startX: number, startZ: number, endX: number, endZ: number, segments: number) => {
      for (let i = 0; i < segments; i++) {
        const t = i / segments;
        path.push(new THREE.Vector2(startX + (endX - startX) * t, startZ + (endZ - startZ) * t));
      }
    };
    const addArc = (centerX: number, centerZ: number, start: number, end: number, segments: number) => {
      const radius = 14;
      for (let i = 0; i < segments; i++) {
        const angle = start + ((end - start) * i) / segments;
        path.push(new THREE.Vector2(centerX + radius * Math.cos(angle), centerZ + radius * Math.sin(angle)));
      }
    };

    addLine(-36, -50, 36, -50, 16);
    addArc(36, -36, -Math.PI / 2, 0, 8);
    addLine(50, -36, 50, 36, 16);
    addArc(36, 36, 0, Math.PI / 2, 8);
    addLine(36, 50, -36, 50, 16);
    addArc(-36, 36, Math.PI / 2, Math.PI, 8);
    addLine(-50, 36, -50, -36, 16);
    addArc(-36, -36, Math.PI, (Math.PI * 3) / 2, 8);

    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const crossSection = [-1, -0.65, -0.3, 0, 0.3, 0.65, 1];
    for (let i = 0; i < path.length; i++) {
      const previous = path[(i + path.length - 1) % path.length];
      const next = path[(i + 1) % path.length];
      const tangent = next.clone().sub(previous).normalize();
      const normal = new THREE.Vector2(-tangent.y, tangent.x);
      const fraction = i / path.length;
      const peakHeight = 8.3 + 1.1 * Math.sin(fraction * Math.PI * 16) + 0.5 * Math.sin(fraction * Math.PI * 32 + 0.8);
      const halfWidth = (peakHeight + 2) / Math.tan(Math.PI / 3);

      for (let j = 0; j < crossSection.length; j++) {
        const sectionPosition = crossSection[j];
        const offset = sectionPosition * halfWidth;
        const height = peakHeight - (peakHeight + 2) * Math.abs(sectionPosition);
        const x = path[i].x + normal.x * offset;
        const z = path[i].y + normal.y * offset;
        vertices.push(x, height, z);
        uvs.push((x + 50) / 100, (z + 50) / 100);
      }
    }

    for (let i = 0; i < path.length; i++) {
      const next = (i + 1) % path.length;
      for (let j = 0; j < crossSection.length - 1; j++) {
        const a = i * crossSection.length + j;
        const b = a + 1;
        const c = next * crossSection.length + j;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }, []);
  const mountainMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: sandTexture,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
    [sandTexture],
  );

  return (
    <>
      <RigidBody
        type="fixed"
        friction={3}
        frictionCombineRule={CoefficientCombineRule.Max}
        restitution={0}
        colliders="trimesh"
      >
        <mesh castShadow receiveShadow geometry={geometry}>
          <meshStandardMaterial map={sandTexture} roughness={1} side={THREE.DoubleSide} />
        </mesh>
      </RigidBody>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[2, 15, 62]} position={[-60, 10, 0]} />
        <CuboidCollider args={[2, 15, 62]} position={[60, 10, 0]} />
        <CuboidCollider args={[62, 15, 2]} position={[0, 10, -60]} />
        <CuboidCollider args={[62, 15, 2]} position={[0, 10, 60]} />
      </RigidBody>
      <RigidBody type="fixed" colliders={false}>
        <MeshCollider type="trimesh">
          <mesh castShadow receiveShadow geometry={mountainGeometry} material={mountainMaterial} />
        </MeshCollider>
      </RigidBody>
    </>
  );
}

useGLTF.preload('/desert.glb');
