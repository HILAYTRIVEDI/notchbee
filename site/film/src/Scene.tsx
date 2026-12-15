import { useLayoutEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { MacBook } from "./three/MacBook";
import { Studio } from "./three/Studio";
import { KEYS, poseAt, type Key } from "./three/cameraPath";

const CameraRig = ({ keys }: { keys: Key[] }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const pose = poseAt(frame / fps, keys);
  useLayoutEffect(() => {
    camera.position.copy(pose.position);
    camera.up.set(0, 1, 0);
    camera.lookAt(pose.target);
    camera.fov = pose.fov;
    camera.near = 0.5;
    camera.far = 900;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

/** Multisampled render, then a bokeh depth-of-field pass focused on the point the camera is looking at. */
const DepthOfField = ({ keys }: { keys: Key[] }) => {
  const { gl, scene, camera, size } = useThree();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pose = poseAt(frame / fps, keys);
  const { composer, bokeh } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width * 2, size.height * 2, { samples: 8, type: THREE.HalfFloatType });
    const composer = new EffectComposer(gl, target);
    composer.setPixelRatio(1);
    composer.setSize(size.width * 2, size.height * 2);
    composer.addPass(new RenderPass(scene, camera));
    const bokeh = new BokehPass(scene, camera, { focus: 50, aperture: 0.0002, maxblur: 0.01 });
    composer.addPass(bokeh);
    composer.addPass(new OutputPass());
    return { composer, bokeh };
  }, [gl, scene, camera, size.width, size.height]);

  // Taking over the render loop (priority 1) makes Remotion's per-frame advance() draw through the composer.
  useFrame(() => {
    const uniforms = bokeh.uniforms as Record<string, { value: number }>;
    uniforms.focus.value = pose.dist;
    uniforms.maxblur.value = 0.016;
    uniforms.aperture.value = 0.016 / (pose.range * 2.2);
    composer.render();
  }, 1);
  return null;
};

export const Scene = ({ screen, dof = true, keys = KEYS }: { screen: THREE.Texture | null; dof?: boolean; keys?: Key[] }) => (
  <>
    <CameraRig keys={keys} />
    <Studio />
    <MacBook screen={screen} />
    {dof ? <DepthOfField keys={keys} /> : null}
  </>
);
