"use client";

import { Suspense, useRef, useEffect, useMemo } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { ContactShadows, useGLTF, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { FBXLoader } from "three-stdlib";
import { useAudioAnalyser } from "@/lib/useAudioAnalyser";

const MODEL = "/Models/avatar.glb";
const IDLE = "/Animations/Idle.fbx";

// --- Constants ---
const DEG2RAD = Math.PI / 180;
const HEAD_MAX_Y = 15 * DEG2RAD; // ±15°
const HEAD_MAX_X = 10 * DEG2RAD; // ±10°
const HEAD_LERP_SPEED = 0.05;
const BLINK_DURATION = 0.15; // seconds
const BLINK_MIN_INTERVAL = 2; // seconds
const BLINK_MAX_INTERVAL = 5; // seconds

// ===================================================================
// AvatarModel — all animation logic lives here
// ===================================================================
function AvatarModel({ isSpeaking }: { isSpeaking: boolean }) {
  const avatar = useGLTF(MODEL);
  const idle = useLoader(FBXLoader, IDLE);

  const group = useRef<THREE.Group>(null!);
  const mixer = useRef<THREE.AnimationMixer | null>(null);

  // --- Pre-cached bone & morph refs ---
  const headBone = useRef<THREE.Bone | null>(null);

  // Morph target refs (mesh + index)
  const mouthOpenMesh = useRef<THREE.Mesh | null>(null);
  const mouthOpenIndex = useRef(-1);
  const eyeBlinkLeftMesh = useRef<THREE.Mesh | null>(null);
  const eyeBlinkLeftIndex = useRef(-1);
  const eyeBlinkRightMesh = useRef<THREE.Mesh | null>(null);
  const eyeBlinkRightIndex = useRef(-1);

  // Eye bones fallback for blink
  const leftEyeBone = useRef<THREE.Bone | null>(null);
  const rightEyeBone = useRef<THREE.Bone | null>(null);

  // --- Animation state (all in refs — zero allocations in useFrame) ---
  const blinkTimer = useRef(Math.random() * 3 + BLINK_MIN_INTERVAL);
  const blinkProgress = useRef(-1); // -1 = not blinking
  const headTargetX = useRef(0);
  const headTargetY = useRef(0);
  const headCurrentX = useRef(0);
  const headCurrentY = useRef(0);
  const baseGroupY = useRef(0);

  // Smooth lip sync value
  const smoothMouthOpen = useRef(0);

  const { mouse } = useThree();
  const { getVolume } = useAudioAnalyser();

  // Generate a random next blink interval
  const nextBlinkInterval = () =>
    BLINK_MIN_INTERVAL + Math.random() * (BLINK_MAX_INTERVAL - BLINK_MIN_INTERVAL);

  // ---- Setup: traverse model once to cache all refs ----
  useEffect(() => {
    mixer.current = new THREE.AnimationMixer(avatar.scene);

    if (idle.animations.length > 0) {
      const action = mixer.current.clipAction(idle.animations[0]);
      action.play();
    }

    avatar.scene.traverse((obj: THREE.Object3D) => {
      // --- Bones ---
      if ((obj as THREE.Bone).isBone) {
        const name = obj.name.toLowerCase();
        if (name.includes("head") && !headBone.current) {
          headBone.current = obj as THREE.Bone;
        }
        if (name.includes("lefteye") || name.includes("eye_l") || name.includes("eye.l")) {
          leftEyeBone.current = obj as THREE.Bone;
        }
        if (name.includes("righteye") || name.includes("eye_r") || name.includes("eye.r")) {
          rightEyeBone.current = obj as THREE.Bone;
        }
      }

      // --- Meshes with morph targets ---
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        if (mesh.material) {
          (mesh.material as THREE.Material).side = THREE.DoubleSide;
        }

        const dict = mesh.morphTargetDictionary;
        if (dict && mesh.morphTargetInfluences) {
          // Log morph targets for debugging as requested
          console.log(`Morph Targets detected on mesh '${mesh.name}':`, dict);

          // Find exact or case-insensitive matches for required blendshapes
          const findKey = (searchStr: string) => 
            Object.keys(dict).find(k => k.toLowerCase() === searchStr.toLowerCase());

          const mouthOpenKey =
              findKey("mouthOpen") ||
              findKey("jawOpen") ||
              findKey("viseme_aa");
          if (mouthOpenKey && mouthOpenIndex.current === -1) {
            mouthOpenMesh.current = mesh;
            mouthOpenIndex.current = dict[mouthOpenKey];
          }

          const blinkLeftKey = findKey("eyeBlinkLeft") || findKey("blink_l");
          if (blinkLeftKey && eyeBlinkLeftIndex.current === -1) {
            eyeBlinkLeftMesh.current = mesh;
            eyeBlinkLeftIndex.current = dict[blinkLeftKey];
          }

          const blinkRightKey = findKey("eyeBlinkRight") || findKey("blink_r");
          if (blinkRightKey && eyeBlinkRightIndex.current === -1) {
            eyeBlinkRightMesh.current = mesh;
            eyeBlinkRightIndex.current = dict[blinkRightKey];
          }
        }
      }
    });

    // Store the base Y position for breathing animation
    // Note: We don't store baseGroupY.current here anymore because it locks the Y 
    // position to whatever it was on mount, overriding our props!
  }, [avatar, idle]);

  // ---- Single useFrame: all animations ----
  useFrame((state, delta) => {
    const time = state.clock.elapsedTime;

    // 1. Animation mixer update
    if (mixer.current) mixer.current.update(delta);

    // 2. Idle animation — additive sway & breathing
    if (group.current) {
      // Gentle body sway
      group.current.rotation.y = Math.sin(time * 0.5) * 0.02;
      // Breathing (we use a separate object or apply delta, but since we have a direct group ref,
      // it's safest to wrap the primitive in an inner group for animation to not fight the outer position prop)
      // Actually, since this is just a subtle effect, we can apply it to the avatar scene instead of the group!
      avatar.scene.position.y = Math.sin(time * 1.5) * 0.003;
    }

    // 3. Lip sync — morph target driven by audio amplitude
    if (
      mouthOpenMesh.current &&
      mouthOpenMesh.current.morphTargetInfluences &&
      mouthOpenIndex.current >= 0
    ) {
      const rawVolume = getVolume();
      // Increase intensity slightly when speaking
      const targetMouth = isSpeaking
  ? Math.min(rawVolume * 1.3, 1)
  : 0;
      // Smooth the value to avoid jitter
      smoothMouthOpen.current = THREE.MathUtils.lerp(
  smoothMouthOpen.current,
  targetMouth,
  0.25
);
      mouthOpenMesh.current.morphTargetInfluences[mouthOpenIndex.current] =
        smoothMouthOpen.current;
    }

    

    // 4. Eye blinking state machine
    blinkTimer.current -= delta;

    if (blinkTimer.current <= 0 && blinkProgress.current < 0) {
      // Start a blink
      blinkProgress.current = 0;
    }

    if (blinkProgress.current >= 0) {
      blinkProgress.current += delta;
      // Blink curve: 0→1→0 over BLINK_DURATION
      const t = blinkProgress.current / BLINK_DURATION;
      // Triangle wave: peaks at t=0.5
      const blinkValue = t < 0.5 ? t * 2 : (1 - t) * 2;
      const clampedBlink = Math.max(0, Math.min(1, blinkValue));

      // Try morph targets first
      const hasBlinkMorphs =
        eyeBlinkLeftMesh.current &&
        eyeBlinkLeftIndex.current >= 0 &&
        eyeBlinkRightMesh.current &&
        eyeBlinkRightIndex.current >= 0;

      if (hasBlinkMorphs) {
        eyeBlinkLeftMesh.current!.morphTargetInfluences![
          eyeBlinkLeftIndex.current
        ] = clampedBlink;
        eyeBlinkRightMesh.current!.morphTargetInfluences![
          eyeBlinkRightIndex.current
        ] = clampedBlink;
      } else if (leftEyeBone.current && rightEyeBone.current) {
        // Fallback: scale eye bones on Y axis
        const scaleY = 1 - clampedBlink * 0.9; // 1 → 0.1 → 1
        leftEyeBone.current.scale.y = scaleY;
        rightEyeBone.current.scale.y = scaleY;
      }

      // Blink complete
      if (blinkProgress.current >= BLINK_DURATION) {
        blinkProgress.current = -1;
        blinkTimer.current = nextBlinkInterval();

        // Reset morph/bone values to clean state
        if (hasBlinkMorphs) {
          eyeBlinkLeftMesh.current!.morphTargetInfluences![
            eyeBlinkLeftIndex.current
          ] = 0;
          eyeBlinkRightMesh.current!.morphTargetInfluences![
            eyeBlinkRightIndex.current
          ] = 0;
        } else if (leftEyeBone.current && rightEyeBone.current) {
          leftEyeBone.current.scale.y = 1;
          rightEyeBone.current.scale.y = 1;
        }
      }
    }

    const rawVolume = getVolume();

    // 5. Head tracking with lerp and limits
    if (headBone.current) {
      // Calculate target rotation from mouse (NDC -1..1)
      headTargetY.current = THREE.MathUtils.clamp(
        mouse.x * HEAD_MAX_Y * 2,
        -HEAD_MAX_Y,
        HEAD_MAX_Y
      );
      headTargetX.current = THREE.MathUtils.clamp(
        -mouse.y * HEAD_MAX_X * 2,
        -HEAD_MAX_X,
        HEAD_MAX_X
      );

      // Reduce tracking intensity during speaking for a more natural look
      const trackingIntensity = isSpeaking ? 0.5 : 1.0;

      // Smooth interpolation
      headCurrentY.current = THREE.MathUtils.lerp(
        headCurrentY.current,
        headTargetY.current * trackingIntensity,
        HEAD_LERP_SPEED
      );
      headCurrentX.current = THREE.MathUtils.lerp(
        headCurrentX.current,
        headTargetX.current * trackingIntensity,
        HEAD_LERP_SPEED
      );

      // Add subtle head micro-movement during idle
      const microX = Math.sin(time * 0.7) * 0.008;
      const microY = Math.sin(time * 0.5) * 0.005;

      headBone.current.rotation.y = headCurrentY.current + microY;
      headBone.current.rotation.x = headCurrentX.current + microX;
    }
  });

  return (
    <group ref={group} position={[0, -0.8, 0]} scale={1.7}>
      <primitive object={avatar.scene} />
    </group>
  );

  
}

// ===================================================================
// Avatar — Canvas wrapper (public API unchanged)
// ===================================================================
export default function Avatar({ isSpeaking = false }) {
  return (
    <div className="w-full h-full">
      <Canvas
        camera={{ position: [0, 1.2, 5], fov: 35 }}
        shadows
        style={{ background: "transparent" }}
        gl={{
          antialias: true,
          alpha: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
        }}
      >
        {/* ===== REALISTIC OFFICE LIGHTING ===== */}

        {/* 1. Global ambient — soft base fill so nothing is pure black */}
        <ambientLight intensity={0.5} color="#f0ece6" />

        {/* 2. Hemisphere light — mimics ceiling (cool white) vs floor (warm bounce) */}
        <hemisphereLight args={["#e8eaf0", "#d4c8b0", 0.6]} />

        {/* 3. Key light — bright warm sunlight from glass windows (right side) */}
        <directionalLight
          position={[6, 8, 3]}
          intensity={2.0}
          color="#fff5e6"
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={0.1}
          shadow-camera-far={20}
          shadow-camera-left={-3}
          shadow-camera-right={3}
          shadow-camera-top={3}
          shadow-camera-bottom={-3}
          shadow-bias={-0.001}
        />

        {/* 4. Fill light — subtle cool overhead strip light (from above/front) */}
        <directionalLight
          position={[0, 7, 5]}
          intensity={0.8}
          color="#e0e4ef"
        />

        {/* 5. Rim/back light — gives edge separation from background */}
        <directionalLight
          position={[-4, 4, -3]}
          intensity={0.5}
          color="#c8d4f0"
        />

        {/* 6. Soft fill from left — simulates wall bounce light */}
        <pointLight position={[-5, 2, 2]} intensity={0.4} color="#e8e0d8" distance={15} decay={2} />

        {/* 7. Under-chin fill — prevents harsh shadows under face */}
        <pointLight position={[0, 0.5, 4]} intensity={0.3} color="#fff0e0" distance={10} decay={2} />

        <Suspense fallback={null}>
          <AvatarModel isSpeaking={isSpeaking} />
        </Suspense>

        <ContactShadows
          position={[0, -2.6, 0]}
          opacity={0.35}
          scale={8}
          blur={2.5}
          color="#394060"
        />

        {/* Locked camera — no user interaction, just aims at avatar chest */}
        <OrbitControls
          enableRotate={false}
          enablePan={false}
          enableZoom={false}
          target={[0, 1.2, 0]}
        />

      </Canvas>
    </div>
  );
}