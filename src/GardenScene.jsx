import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BOARD_WIDTH = 11.6;
const BOARD_DEPTH = 7.15;
const TEXTURE_WIDTH = 1024;
const TEXTURE_HEIGHT = 640;
const STONE_COLORS = ['#78877c', '#9a9a88', '#626f66'];
const RAKE_PROFILES = {
  fine: { prongs: 5, gap: 8, lineWidth: 2.2 },
  classic: { prongs: 7, gap: 9, lineWidth: 3 },
  wide: { prongs: 9, gap: 10, lineWidth: 3.8 },
};
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function prepareSandCanvas(context, canvas) {
  context.fillStyle = '#888888';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, 'rgba(255,255,255,0.045)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.035)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.save();
  for (let i = 0; i < 24000; i += 1) {
    const shade = Math.random() > 0.5 ? 255 : 0;
    context.fillStyle = `rgba(${shade},${shade},${shade},${Math.random() * 0.06})`;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1, 1);
  }
  context.restore();
}

function createStoneGeometry(seed) {
  const geometry = mergeVertices(new THREE.IcosahedronGeometry(0.62, 5));
  const positions = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  for (let index = 0; index < positions.count; index += 1) {
    vertex.fromBufferAttribute(positions, index);
    const variation = (
      Math.sin(vertex.x * 17 + seed * 2.1) *
      Math.sin(vertex.y * 13 + seed * 1.7) *
      Math.cos(vertex.z * 15 - seed)
    ) * 0.035;
    vertex.normalize().multiplyScalar(0.62 + variation);
    positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const STONE_GEOMETRIES = STONE_COLORS.map((_, index) => createStoneGeometry(index));

function drawSmoothPath(context, points, profile, tineOffset) {
  const shifted = points.map((point, index) => {
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(points.length - 1, index + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    return {
      x: point.x - (dy / length) * tineOffset,
      y: point.y + (dx / length) * tineOffset,
    };
  });

  context.beginPath();
  context.moveTo(shifted[0].x, shifted[0].y);
  for (let i = 1; i < shifted.length - 1; i += 1) {
    const midpointX = (shifted[i].x + shifted[i + 1].x) / 2;
    const midpointY = (shifted[i].y + shifted[i + 1].y) / 2;
    context.quadraticCurveTo(shifted[i].x, shifted[i].y, midpointX, midpointY);
  }
  if (shifted.length > 1) {
    const last = shifted[shifted.length - 1];
    context.lineTo(last.x, last.y);
  }

  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = profile.lineWidth + 2;
  context.strokeStyle = 'rgba(39, 34, 27, 0.58)';
  context.stroke();
  context.lineWidth = profile.lineWidth;
  context.strokeStyle = 'rgba(55, 48, 37, 0.82)';
  context.stroke();
  context.translate(-0.9, -0.9);
  context.lineWidth = 1.1;
  context.strokeStyle = 'rgba(248, 239, 218, 0.68)';
  context.stroke();
  context.translate(0.9, 0.9);
}

function drawRakeStroke(context, stroke) {
  const profile = RAKE_PROFILES[stroke.style] ?? RAKE_PROFILES.classic;
  const points = stroke.points;
  if (points.length < 2) return;
  for (let tine = 0; tine < profile.prongs; tine += 1) {
    const offset = (tine - (profile.prongs - 1) / 2) * profile.gap;
    drawSmoothPath(context, points, profile, offset);
  }
}

function toTexturePoint(point) {
  return {
    x: ((point.x + BOARD_WIDTH / 2) / BOARD_WIDTH) * TEXTURE_WIDTH,
    y: ((point.z + BOARD_DEPTH / 2) / BOARD_DEPTH) * TEXTURE_HEIGHT,
  };
}

function RakeSurface({ stones, setStones, tool, rakeStyle, frozen, selectedStone, setSelectedStone, surface, historyRef, activeStrokeRef, sandEditedRef, redraw }) {
  const interactionRef = useRef({ mode: null, pointerId: null, stoneId: null, lastPoint: null, lastScreenX: 0 });
  const isRakingRef = useRef(false);

  const captureGroundPoint = (event) => {
    const point = new THREE.Vector3();
    return event.ray.intersectPlane(GROUND_PLANE, point) ? point : null;
  };

  const finishInteraction = (event) => {
    const interaction = interactionRef.current;
    if (interaction.pointerId !== event.pointerId) return;
    isRakingRef.current = false;
    if (interaction.mode === 'rake' && activeStrokeRef.current?.points.length > 1) {
      historyRef.current.push(activeStrokeRef.current);
      activeStrokeRef.current = null;
      redraw();
    }
    interactionRef.current = { mode: null, pointerId: null, stoneId: null, lastPoint: null, lastScreenX: 0 };
    if (event.nativeEvent.isTrusted) event.target.releasePointerCapture(event.pointerId);
  };

  const startRake = (event) => {
    isRakingRef.current = !frozen && tool === 'rake';
    if (frozen) return;
    if (tool !== 'rake') {
      setSelectedStone(null);
      return;
    }
    event.stopPropagation();
    const point = toTexturePoint(event.point);
    interactionRef.current = { mode: 'rake', pointerId: event.pointerId, stoneId: null, lastPoint: point, lastScreenX: 0 };
    activeStrokeRef.current = { style: rakeStyle, points: [point] };
    sandEditedRef.current = true;
    setSelectedStone(null);
    if (event.nativeEvent.isTrusted) event.target.setPointerCapture(event.pointerId);
  };

  const rakeMove = (event) => {
    const interaction = interactionRef.current;
    if (frozen || !isRakingRef.current || interaction.mode !== 'rake' || interaction.pointerId !== event.pointerId || !activeStrokeRef.current) return;
    const point = toTexturePoint(event.point);
    const last = interaction.lastPoint;
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;
    activeStrokeRef.current.points.push(point);
    interaction.lastPoint = point;
    redraw(activeStrokeRef.current);
  };

  const beginStoneMove = (event, stone) => {
    event.stopPropagation();
    isRakingRef.current = false;
    if (frozen || tool !== 'move') return;
    const point = captureGroundPoint(event);
    if (!point) return;
    interactionRef.current = {
      mode: 'move',
      pointerId: event.pointerId,
      stoneId: stone.id,
      lastPoint: point,
      lastScreenX: event.nativeEvent.clientX,
    };
    setSelectedStone(stone.id);
    if (event.nativeEvent.isTrusted) event.target.setPointerCapture(event.pointerId);
  };

  const moveStone = (event) => {
    const interaction = interactionRef.current;
    if (frozen || tool !== 'move' || interaction.mode !== 'move' || interaction.pointerId !== event.pointerId) return;
    const point = captureGroundPoint(event);
    if (!point || !interaction.lastPoint) return;
    const rotationDelta = (event.nativeEvent.clientX - interaction.lastScreenX) * 0.012;
    const deltaX = point.x - interaction.lastPoint.x;
    const deltaZ = point.z - interaction.lastPoint.z;
    setStones((current) => current.map((stone) => stone.id === interaction.stoneId
      ? {
          ...stone,
          x: THREE.MathUtils.clamp(stone.x + deltaX, -5.15, 5.15),
          z: THREE.MathUtils.clamp(stone.z + deltaZ, -2.9, 2.9),
          rotation: stone.rotation + rotationDelta,
        }
      : stone));
    interaction.lastPoint = point;
    interaction.lastScreenX = event.nativeEvent.clientX;
  };

  const stoneHandlers = (stone) => ({
    onPointerDown: (event) => beginStoneMove(event, stone),
    onPointerMove: moveStone,
    onPointerUp: finishInteraction,
    onPointerCancel: finishInteraction,
    onPointerOver: (event) => {
      if (!frozen) event.stopPropagation();
    },
  });

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onPointerDown={startRake}
        onPointerMove={rakeMove}
        onPointerUp={finishInteraction}
        onPointerCancel={finishInteraction}
      >
        <planeGeometry args={[BOARD_WIDTH, BOARD_DEPTH, 160, 100]} />
        <meshStandardMaterial
          color="#d9caab"
          roughness={1}
          bumpMap={surface.texture}
          bumpScale={0.24}
          displacementMap={surface.texture}
          displacementScale={0.035}
        />
      </mesh>

      {stones.map((stone) => (
        <group
          key={stone.id}
          position={[stone.x, 0, stone.z]}
          rotation={[0, stone.rotation, 0]}
          scale={stone.scale}
          {...stoneHandlers(stone)}
        >
          <mesh position={[0, 0.02, 0]} scale={[0.76, 0.025, 0.56]}>
            <sphereGeometry args={[1, 24, 16]} />
            <meshBasicMaterial color="#302b24" transparent opacity={0.2} depthWrite={false} />
          </mesh>
          <mesh castShadow receiveShadow position={[0, 0.29, 0]} scale={[1.05, 0.48, 0.78]}>
            <primitive object={STONE_GEOMETRIES[stone.tone % STONE_GEOMETRIES.length]} attach="geometry" />
            <meshStandardMaterial
              color={STONE_COLORS[stone.tone % STONE_COLORS.length]}
              roughness={0.9}
              metalness={0}
              emissive={selectedStone === stone.id ? '#293a2d' : '#000000'}
              emissiveIntensity={selectedStone === stone.id ? 0.28 : 0}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Sunlight({ frozen }) {
  const lightRef = useRef();
  useFrame(({ clock }) => {
    if (!frozen || !lightRef.current) return;
    const time = clock.elapsedTime * 0.08;
    lightRef.current.position.x = -4 + Math.sin(time) * 1.2;
    lightRef.current.position.z = 5 + Math.cos(time) * 1.2;
  });
  return (
    <directionalLight
      ref={lightRef}
      color="#ffedce"
      intensity={2.25}
      position={[-4, 9, 5]}
      castShadow
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      shadow-camera-left={-8}
      shadow-camera-right={8}
      shadow-camera-top={8}
      shadow-camera-bottom={-8}
      shadow-bias={-0.00015}
    />
  );
}

function ResponsiveCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    camera.position.set(0, 12.4, 12.5);
    camera.fov = size.width < 600 ? 44 : 36;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width]);
  return null;
}

function GardenContents(props) {
  const { frozen } = props;
  return (
    <>
      <ResponsiveCamera />
      <color attach="background" args={['#f3efe3']} />
      <fog attach="fog" args={['#f3efe3', 18, 34]} />
      <hemisphereLight color="#fff9ed" groundColor="#8e8879" intensity={1.5} />
      <Sunlight frozen={frozen} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.31, 0]} receiveShadow>
        <planeGeometry args={[120, 120]} />
        <meshStandardMaterial color="#f3efe3" roughness={1} />
      </mesh>
      <SandboxFrame />
      <RakeSurface {...props} />
      <ContactShadows position={[0, 0.015, 0]} scale={14} opacity={0.42} blur={3.5} far={3.5} />
      {frozen && <Sparkles count={25} scale={[10.8, 2.8, 6.5]} position={[0, 1.5, 0]} size={2} speed={0.15} opacity={0.22} color="#fff2cf" />}
    </>
  );
}

function SandboxFrame() {
  const wood = '#756858';
  const railHeight = 0.22;
  const railThickness = 0.2;
  return (
    <group>
      <mesh position={[0, -railHeight / 2, -(BOARD_DEPTH + railThickness) / 2]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_WIDTH + railThickness, railHeight, railThickness]} />
        <meshStandardMaterial color={wood} roughness={0.9} />
      </mesh>
      <mesh position={[0, -railHeight / 2, (BOARD_DEPTH + railThickness) / 2]} castShadow receiveShadow>
        <boxGeometry args={[BOARD_WIDTH + railThickness, railHeight, railThickness]} />
        <meshStandardMaterial color={wood} roughness={0.9} />
      </mesh>
      <mesh position={[-(BOARD_WIDTH + railThickness) / 2, -railHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[railThickness, railHeight, BOARD_DEPTH]} />
        <meshStandardMaterial color={wood} roughness={0.9} />
      </mesh>
      <mesh position={[(BOARD_WIDTH + railThickness) / 2, -railHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[railThickness, railHeight, BOARD_DEPTH]} />
        <meshStandardMaterial color={wood} roughness={0.9} />
      </mesh>
    </group>
  );
}

export default function GardenScene({
  stones,
  setStones,
  tool,
  rakeStyle,
  frozen,
  selectedStone,
  setSelectedStone,
  sandApiRef,
  initialSandData,
}) {
  const historyRef = useRef([]);
  const activeStrokeRef = useRef(null);
  const sandEditedRef = useRef(false);
  const surface = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = TEXTURE_WIDTH;
    canvas.height = TEXTURE_HEIGHT;
    const context = canvas.getContext('2d');
    prepareSandCanvas(context, canvas);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 4;
    return { canvas, context, texture };
  }, []);
  const baseSandRef = useRef(null);

  useEffect(() => {
    const base = document.createElement('canvas');
    base.width = TEXTURE_WIDTH;
    base.height = TEXTURE_HEIGHT;
    base.getContext('2d').drawImage(surface.canvas, 0, 0);
    baseSandRef.current = base;
  }, [surface]);

  const redraw = useCallback((activeStroke = null) => {
    const { canvas, context, texture } = surface;
    if (baseSandRef.current) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(baseSandRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      prepareSandCanvas(context, canvas);
    }
    historyRef.current.forEach((stroke) => drawRakeStroke(context, stroke));
    if (activeStroke) drawRakeStroke(context, activeStroke);
    // This texture is both the bump and displacement map, so mark it dirty on
    // every redraw (including each active rake stroke) to refresh both effects.
    texture.needsUpdate = true;
  }, [surface]);

  useEffect(() => {
    if (!initialSandData) return undefined;
    const image = new Image();
    image.onload = () => {
      if (sandEditedRef.current) return;
      const base = document.createElement('canvas');
      base.width = TEXTURE_WIDTH;
      base.height = TEXTURE_HEIGHT;
      const baseContext = base.getContext('2d');
      baseContext.drawImage(image, 0, 0, base.width, base.height);
      baseSandRef.current = base;
      redraw();
    };
    image.onerror = (error) => console.error('Could not restore the saved sand texture:', error);
    image.src = initialSandData;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [initialSandData, redraw]);

  useEffect(() => {
    const api = {
      toDataURL: () => surface.canvas.toDataURL('image/png'),
      clear: () => {
        sandEditedRef.current = true;
        historyRef.current = [];
        activeStrokeRef.current = null;
        prepareSandCanvas(surface.context, surface.canvas);
        const base = document.createElement('canvas');
        base.width = TEXTURE_WIDTH;
        base.height = TEXTURE_HEIGHT;
        base.getContext('2d').drawImage(surface.canvas, 0, 0);
        baseSandRef.current = base;
        surface.texture.needsUpdate = true;
      },
    };
    sandApiRef.current = api;
    return () => {
      if (sandApiRef.current === api) sandApiRef.current = null;
    };
  }, [sandApiRef, surface]);

  return (
    <div className={`scene-host absolute inset-0 ${frozen ? 'scene-frozen' : ''}`}>
      <Canvas
        className="garden-canvas"
        shadows
        dpr={[1, 1.7]}
        camera={{ position: [0, 12.4, 12.5], fov: 36, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.12;
        }}
      >
        <GardenContents
          stones={stones}
          setStones={setStones}
          tool={tool}
          rakeStyle={rakeStyle}
          frozen={frozen}
          selectedStone={selectedStone}
          setSelectedStone={setSelectedStone}
          surface={surface}
          historyRef={historyRef}
          activeStrokeRef={activeStrokeRef}
          sandEditedRef={sandEditedRef}
          redraw={redraw}
        />
      </Canvas>
    </div>
  );
}
