"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

/**
 * Cosmic Starfield Space Background (TASK-UI-SPACE-LOGIN-06):
 * - Clean planet-free starry space environment behind the frosted glass ENACTUS login card.
 * - Infinite Z-depth looping starfield with damped mouse parallax.
 * - Preserves DPR cap (<= 2), prefers-reduced-motion, visibilitychange pause,
 *   WebGL fallback, and full WebGL resource disposal on unmount.
 */

let cachedWebGLSupport: boolean | null = null;

function checkWebGLSupport(): boolean {
  if (typeof window === "undefined") return true;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const testCanvas = document.createElement("canvas");
    const gl =
      testCanvas.getContext("webgl2") || testCanvas.getContext("webgl");
    cachedWebGLSupport = Boolean(gl);
    if (gl) {
      // Immediately release the probe context so it never counts against WebGL context limits
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    return cachedWebGLSupport;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

/**
 * Generate a procedural 64x64 radial-gradient circular star sprite texture.
 * Renders a bright round core with a soft luminous halo and zero square edges.
 */
function createCircularStarTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;

  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const center = size / 2;
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  gradient.addColorStop(0.22, "rgba(255, 255, 255, 0.92)");
  gradient.addColorStop(0.48, "rgba(255, 255, 255, 0.38)");
  gradient.addColorStop(0.78, "rgba(255, 255, 255, 0.10)");
  gradient.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export default function SpaceBackground() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglSupported] = useState(checkWebGLSupport);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglSupported) return;

    let animationFrameId: number | null = null;
    let isDisposed = false;
    let isPaused = typeof document !== "undefined" ? document.hidden : false;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // 1. Scene, Camera & Viewport
    const scene = new THREE.Scene();
    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 1000);
    camera.position.set(0, 0, 16);

    // 2. Renderer
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.4;
    container.appendChild(renderer.domElement);

    // 3. Infinite Looping Starfield
    const starCount = 850;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    const starSpeeds = new Float32Array(starCount);

    const starPalettes = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xffe28a),
      new THREE.Color(0x90caf9),
      new THREE.Color(0xe0e7ff),
    ];

    for (let i = 0; i < starCount; i++) {
      const idx = i * 3;
      starPositions[idx] = (Math.random() - 0.5) * 65;
      starPositions[idx + 1] = (Math.random() - 0.5) * 55;
      starPositions[idx + 2] = -45 + Math.random() * 60;
      starSpeeds[i] = 1.0 + Math.random() * 1.8;
      const c = starPalettes[Math.floor(Math.random() * starPalettes.length)];
      starColors[idx] = c.r;
      starColors[idx + 1] = c.g;
      starColors[idx + 2] = c.b;
    }

    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    starGeometry.setAttribute("color", new THREE.BufferAttribute(starColors, 3));

    const starTexture = createCircularStarTexture();

    const starMaterial = new THREE.PointsMaterial({
      size: 0.32,
      map: starTexture ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const starField = new THREE.Points(starGeometry, starMaterial);
    scene.add(starField);

    // 4. Mouse Parallax
    let targetMouseX = 0;
    let targetMouseY = 0;
    let currentMouseX = 0;
    let currentMouseY = 0;

    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / window.innerWidth) * 2 - 1;
      targetMouseY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    // 5. Animation Loop (cancels rAF while tab is hidden or reduced-motion is enabled)
    const clock = new THREE.Clock();

    const stopLoop = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    };

    const animate = () => {
      animationFrameId = null;
      if (isDisposed || isPaused) return;
      animationFrameId = requestAnimationFrame(animate);

      const delta = Math.min(clock.getDelta(), 0.1);
      const motionMultiplier = prefersReducedMotion ? 0.0 : 1.0;

      const lerpSpeed = prefersReducedMotion ? 0.0 : 1 - Math.exp(-delta * 4.2);
      currentMouseX += (targetMouseX - currentMouseX) * lerpSpeed;
      currentMouseY += (targetMouseY - currentMouseY) * lerpSpeed;

      // Infinite Z-depth Starfield
      const positions = starGeometry.attributes.position.array as Float32Array;
      for (let i = 0; i < starCount; i++) {
        const zIdx = i * 3 + 2;
        positions[zIdx] += starSpeeds[i] * delta * 2.5 * motionMultiplier;
        if (positions[zIdx] > 16.5) {
          positions[zIdx] = -42 - Math.random() * 8;
          positions[i * 3] = (Math.random() - 0.5) * 65;
          positions[i * 3 + 1] = (Math.random() - 0.5) * 55;
        }
      }
      starGeometry.attributes.position.needsUpdate = true;
      starField.position.x = currentMouseX * 0.35;
      starField.position.y = -currentMouseY * 0.25;

      camera.rotation.y = -currentMouseX * 0.028;
      camera.rotation.x = currentMouseY * 0.018;

      renderer.render(scene, camera);
    };

    const startLoop = () => {
      if (isDisposed || isPaused || prefersReducedMotion || animationFrameId !== null) {
        return;
      }
      clock.getDelta();
      animationFrameId = requestAnimationFrame(animate);
    };

    renderer.render(scene, camera);
    startLoop();

    // 6. Responsive Resizing
    const handleResize = () => {
      if (!container) return;
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if (prefersReducedMotion) {
        renderer.render(scene, camera);
      }
    };
    window.addEventListener("resize", handleResize);

    // 7. Visibility State
    const handleVisibility = () => {
      isPaused = document.hidden;
      if (isPaused) {
        stopLoop();
      } else {
        startLoop();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    // 8. Full Resource Cleanup
    return () => {
      isDisposed = true;
      stopLoop();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      starGeometry.dispose();
      starMaterial.dispose();
      starTexture?.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [webglSupported]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden bg-[radial-gradient(ellipse_at_75%_25%,#152c6e_0%,#0F1E4A_28%,#070F26_65%,#02040A_100%)]"
    >
      {/* Saturated Cosmic Deep Nebula Radial Blooms */}
      <div className="absolute top-[5%] right-[8%] w-[26rem] h-[26rem] md:w-[38rem] md:h-[38rem] rounded-full bg-blue-600/20 blur-[110px] pointer-events-none" />
      <div className="absolute top-[14%] right-[16%] w-64 h-64 rounded-full bg-[#FFBF10]/12 blur-[90px] pointer-events-none" />
      <div className="absolute bottom-[10%] left-[5%] w-[22rem] h-[22rem] md:w-[32rem] md:h-[32rem] rounded-full bg-indigo-700/25 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[12%] w-56 h-56 rounded-full bg-cyan-600/15 blur-[85px] pointer-events-none" />

      {/* WebGL Fallback */}
      {!webglSupported && (
        <div className="absolute inset-0 bg-gradient-to-b from-[#02040A] via-[#0F1E4A] to-[#02040A] opacity-95" />
      )}
    </div>
  );
}
