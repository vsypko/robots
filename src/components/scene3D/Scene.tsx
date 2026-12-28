import { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrthographicCamera } from '@react-three/drei';
import { SRGBColorSpace, type OrthographicCamera as OrthographicCameraType } from 'three';
import Robot from '../robots/Robot';
import { Physics } from '@react-three/rapier';
import { LidarPoints } from './LidarPoints';
import MainCamera from './MainCamera';
import useSettings from '../../context/useSettings';
import FrameEngine from '../../engine/FrameEngine';
import { initRobots } from '../../utils/types';
import Desert from './Desert';

function MultiCameraRender({
  topCam,
  miniSize = 180,
}: {
  topCam: React.RefObject<OrthographicCameraType | null>;
  miniSize?: number;
}) {
  const { map } = useSettings();

  useFrame(({ gl, size, scene, camera }) => {
    const { width, height } = size;
    gl.autoClear = false;
    gl.setViewport(0, 0, width, height);
    gl.setScissor(0, 0, width, height);
    gl.render(scene, camera);

    if (topCam.current && map) {
      topCam.current.updateProjectionMatrix();
      gl.setScissorTest(true);
      gl.setViewport(8, height - miniSize - 8, miniSize, miniSize);
      gl.setScissor(8, height - miniSize - 8, miniSize, miniSize);
      gl.render(scene, topCam.current!);
      gl.setScissorTest(false);
    }
  });

  return null;
}

export default function Court() {
  const topCamera = useRef<OrthographicCameraType>(null);
  const { light } = useSettings();

  return (
    <Canvas shadows className="flex w-full h-full" gl={{ outputColorSpace: SRGBColorSpace }}>
      <MainCamera />
      <OrthographicCamera
        ref={topCamera}
        position={[0, 20, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        left={-20}
        right={20}
        top={20}
        bottom={-20}
        makeDefault={false}
        near={0.1}
        far={50}
      />

      <MultiCameraRender topCam={topCamera} />

      {light && (
        <group>
          <ambientLight intensity={1} />
          <directionalLight
            castShadow
            position={[60, 45, 35]}
            shadow-mapSize={[2048, 2048]}
            shadow-bias={-0.0001}
            shadow-normalBias={0.02}
            intensity={2}
          >
            <orthographicCamera attach="shadow-camera" args={[-75, 75, 75, -75]} near={1} far={200} />
          </directionalLight>
        </group>
      )}
      <Suspense fallback={null}>
        <Suspense fallback={null}>
          <Physics gravity={[0, -9.81, 0]}>
            {/* <Field /> */}
            <Desert />
            {initRobots && initRobots.map((robot) => <Robot robot={robot} key={robot.name} />)}
            <LidarPoints />
            <FrameEngine />
          </Physics>
        </Suspense>
      </Suspense>
    </Canvas>
  );
}
