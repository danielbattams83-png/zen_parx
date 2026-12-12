import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, RoundedBox, Sparkles } from '@react-three/drei';
import { CuboidCollider, Physics, RigidBody, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BOARD_WIDTH = 11.6;
const BOARD_DEPTH = 7.15;
const TEXTURE_WIDTH = 1024;
const TEXTURE_HEIGHT = 1024;
const STONE_COLORS = ['#4c5253', '#929796', '#b18c68', '#68756d'];
const RAKE_PROFILES = {
  fine: { prongs: 11, gap: 7, lineWidth: 2.2 },
  classic: { prongs: 7, gap: 9, lineWidth: 3 },
  wide: { prongs: 4, gap: 16, lineWidth: 4 },
  leveler: { prongs: 1, gap: 0, lineWidth: 44 },
};
const GROUND_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function prepareSandCanvas(context, canvas) {
  context.fillStyle = '#808080';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, 'rgba(255,255,255,0.045)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.035)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.save();
  for (let i = 0; i < 36000; i += 1) {
    const shade = Math.random() > 0.5 ? 255 : 0;
    context.fillStyle = `rgba(${shade},${shade},${shade},${Math.random() * 0.055})`;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1, 1);
  }
  context.restore();
}

function createWoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#a77a54';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let line = 0; line < 180; line += 1) {
    const y = Math.random() * canvas.height;
    context.beginPath();
    context.moveTo(0, y);
    context.bezierCurveTo(canvas.width * 0.3, y + Math.random() * 8 - 4, canvas.width * 0.7, y + Math.random() * 8 - 4, canvas.width, y + Math.random() * 5 - 2.5);
    context.strokeStyle = Math.random() > 0.52 ? 'rgba(54,31,19,0.11)' : 'rgba(238,191,137,0.12)';
    context.lineWidth = Math.random() * 2.2 + 0.35;
    context.stroke();
  }
  for (let knot = 0; knot < 12; knot += 1) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    context.beginPath();
    context.ellipse(x, y, Math.random() * 20 + 5, Math.random() * 4 + 1, 0, 0, Math.PI * 2);
    context.strokeStyle = 'rgba(50,30,19,0.16)';
    context.lineWidth = 1.5;
    context.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createStoneTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  context.fillStyle = '#aaaaaa';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 16000; i += 1) {
    const gray = 55 + Math.random() * 165;
    context.fillStyle = `rgba(${gray},${gray},${gray},${Math.random() * 0.2})`;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 2 + 0.4, Math.random() * 2 + 0.4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function createSandColorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext('2d');
  context.fillStyle = '#e4d4b5';
  context.fillRect(0, 0, canvas.width, canvas.height);
  for (let grain = 0; grain < 72000; grain += 1) {
    const shade = Math.random() > 0.52 ? '255, 249, 228' : '111, 93, 65';
    context.fillStyle = `rgba(${shade}, ${Math.random() * 0.09})`;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 1.8 + 0.35, Math.random() * 1.8 + 0.35);
  }
  for (let patch = 0; patch < 3500; patch += 1) {
    context.fillStyle = `rgba(126, 107, 77, ${Math.random() * 0.045})`;
    context.beginPath();
    context.ellipse(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 2.4 + 0.8, Math.random() * 1.8 + 0.5, Math.random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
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
    ) * 0.055;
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
  context.lineWidth = profile.lineWidth + 5;
  context.strokeStyle = 'rgba(39, 33, 25, 0.72)';
  context.stroke();
  context.lineWidth = profile.lineWidth;
  context.strokeStyle = 'rgba(48, 41, 31, 0.9)';
  context.stroke();
  const first = shifted[0];
  const last = shifted[shifted.length - 1];
  const normalLength = Math.hypot(last.x - first.x, last.y - first.y) || 1;
  const normalX = -(last.y - first.y) / normalLength;
  const normalY = (last.x - first.x) / normalLength;
  context.lineWidth = Math.max(1.2, profile.lineWidth * 0.28);
  context.strokeStyle = 'rgba(247, 235, 211, 0.82)';
  context.translate(normalX * 2.2, normalY * 2.2);
  context.stroke();
  context.translate(-normalX * 4.4, -normalY * 4.4);
  context.strokeStyle = 'rgba(225, 211, 184, 0.58)';
  context.stroke();
  context.translate(normalX * 2.2, normalY * 2.2);
}

function drawRakeStroke(context, stroke) {
  const profile = RAKE_PROFILES[stroke.style] ?? RAKE_PROFILES.classic;
  const points = stroke.points;
  if (!points.length) return;
  if (points.length === 1) {
    for (let tine = 0; tine < profile.prongs; tine += 1) {
      const offset = (tine - (profile.prongs - 1) / 2) * profile.gap;
      context.beginPath();
      context.arc(points[0].x, points[0].y + offset, Math.max(2, profile.lineWidth * 0.7), 0, Math.PI * 2);
      context.fillStyle = 'rgba(48, 41, 31, 0.72)';
      context.fill();
    }
    return;
  }
  for (let tine = 0; tine < profile.prongs; tine += 1) {
    const offset = (tine - (profile.prongs - 1) / 2) * profile.gap;
    drawSmoothPath(context, points, profile, offset);
  }
}

function drawSandFootprint(context, footprint) {
  context.save();
  context.translate(footprint.x, footprint.y);
  context.scale(footprint.radiusX, footprint.radiusY);
  const compression = context.createRadialGradient(0, 0, 0.12, 0, 0, 1);
  compression.addColorStop(0, 'rgba(61, 53, 43, 0.48)');
  compression.addColorStop(0.66, 'rgba(74, 65, 52, 0.22)');
  compression.addColorStop(1, 'rgba(115, 100, 76, 0)');
  context.beginPath();
  context.arc(0, 0, 1, 0, Math.PI * 2);
  context.fillStyle = compression;
  context.fill();
  context.beginPath();
  context.ellipse(0, 0, 0.83, 0.83, 0, 0, Math.PI * 2);
  context.strokeStyle = 'rgba(239, 226, 198, 0.34)';
  context.lineWidth = 0.035;
  context.stroke();
  context.restore();
}

function toTexturePoint(uv) {
  return {
    x: THREE.MathUtils.clamp(uv.x, 0, 1) * (TEXTURE_WIDTH - 1),
    y: THREE.MathUtils.clamp(1 - uv.y, 0, 1) * (TEXTURE_HEIGHT - 1),
  };
}

function StoneBody({ stone, stoneTexture, selectedStone, setSelectedStone, tool, frozen, onSettle, onSandImpact, onStoneImpact }) {
  const bodyRef = useRef(null);
  const draggingRef = useRef(false);
  const targetRef = useRef(new THREE.Vector3());
  const offsetRef = useRef(new THREE.Vector3());
  const previousTargetRef = useRef(new THREE.Vector3());
  const releaseVelocityRef = useRef(new THREE.Vector3());
  const lastMoveTimeRef = useRef(0);
  const { rapier } = useRapier();
  const scale = stone.scale;
  const position = [stone.x, stone.y ?? 0.31 * scale, stone.z];
  const initialRotation = stone.quaternion
    ? new THREE.Euler().setFromQuaternion(new THREE.Quaternion(stone.quaternion.x, stone.quaternion.y, stone.quaternion.z, stone.quaternion.w), 'YXZ').toArray()
    : [0, stone.rotation, 0];

  const saveTransform = () => {
    if (!bodyRef.current) return;
    const p = bodyRef.current.translation();
    const q = bodyRef.current.rotation();
    const rotation = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w), 'YXZ');
    onSettle(stone.id, {
      x: p.x,
      y: p.y,
      z: p.z,
      rotation: rotation.y,
      quaternion: { x: q.x, y: q.y, z: q.z, w: q.w },
    });
  };

  useFrame(() => {
    if (draggingRef.current && bodyRef.current) {
      bodyRef.current.setNextKinematicTranslation(targetRef.current);
    }
  });

  const pickUp = (event) => {
    if (frozen || tool !== 'move' || !bodyRef.current) {
      if (tool === 'rake') event.stopPropagation();
      return;
    }
    event.stopPropagation();
    const groundPoint = new THREE.Vector3();
    if (!event.ray.intersectPlane(GROUND_PLANE, groundPoint)) return;
    const current = bodyRef.current.translation();
    offsetRef.current.set(current.x - groundPoint.x, 0, current.z - groundPoint.z);
    targetRef.current.set(current.x, Math.max(current.y + 0.26, 0.6), current.z);
    previousTargetRef.current.copy(targetRef.current);
    releaseVelocityRef.current.set(0, 0, 0);
    lastMoveTimeRef.current = event.nativeEvent.timeStamp;
    draggingRef.current = true;
    bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
    setSelectedStone(stone.id);
    if (event.nativeEvent.isTrusted) {
      try { event.target.setPointerCapture(event.pointerId); } catch { /* Some embedded browsers do not expose pointer capture. */ }
    }
  };

  const drag = (event) => {
    if (!draggingRef.current || !bodyRef.current) {
      if (tool === 'rake') event.stopPropagation();
      return;
    }
    event.stopPropagation();
    const groundPoint = new THREE.Vector3();
    if (!event.ray.intersectPlane(GROUND_PLANE, groundPoint)) return;
    const now = event.nativeEvent.timeStamp;
    const dt = THREE.MathUtils.clamp((now - lastMoveTimeRef.current) / 1000, 0.008, 0.12);
    targetRef.current.set(
      THREE.MathUtils.clamp(groundPoint.x + offsetRef.current.x, -5.15, 5.15),
      targetRef.current.y,
      THREE.MathUtils.clamp(groundPoint.z + offsetRef.current.z, -2.95, 2.95),
    );
    releaseVelocityRef.current.set(
      THREE.MathUtils.clamp((targetRef.current.x - previousTargetRef.current.x) / dt * 0.08, -1.1, 1.1),
      -0.12,
      THREE.MathUtils.clamp((targetRef.current.z - previousTargetRef.current.z) / dt * 0.08, -1.1, 1.1),
    );
    previousTargetRef.current.copy(targetRef.current);
    lastMoveTimeRef.current = now;
  };

  const drop = (event) => {
    if (!draggingRef.current || !bodyRef.current) return;
    event.stopPropagation();
    draggingRef.current = false;
    bodyRef.current.setTranslation(targetRef.current, true);
    bodyRef.current.setBodyType(rapier.RigidBodyType.Dynamic, true);
    bodyRef.current.setLinvel(releaseVelocityRef.current, true);
    bodyRef.current.wakeUp();
    onSettle(stone.id, { x: targetRef.current.x, y: targetRef.current.y, z: targetRef.current.z });
    if (event.nativeEvent.isTrusted) {
      try { event.target.releasePointerCapture(event.pointerId); } catch { /* Capture may already be released. */ }
    }
    window.setTimeout(saveTransform, 1200);
  };

  const collision = ({ other }) => {
    const otherData = other.rigidBodyObject?.userData ?? other.colliderObject?.userData ?? other.rigidBody?.userData ?? {};
    if (otherData.kind === 'sand') {
      const p = bodyRef.current?.translation();
      if (p) onSandImpact(p.x, p.z, 0.36 * scale);
    } else if (otherData.kind === 'stone') {
      onStoneImpact();
    }
  };

  return (
    <RigidBody
      ref={bodyRef}
      type="dynamic"
      colliders={false}
      position={position}
      rotation={initialRotation}
      linearDamping={0.45}
      angularDamping={1.65}
      gravityScale={1}
      canSleep
      ccd
      userData={{ kind: 'stone', id: stone.id }}
      onCollisionEnter={collision}
      onSleep={saveTransform}
    >
      <CuboidCollider args={[0.58 * scale, 0.3 * scale, 0.43 * scale]} friction={1.8} restitution={0.015} />
      <mesh
        castShadow
        receiveShadow
        scale={[1.05 * scale, 0.48 * scale, 0.78 * scale]}
        onPointerDown={pickUp}
        onPointerMove={drag}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <primitive object={STONE_GEOMETRIES[stone.tone % STONE_GEOMETRIES.length]} attach="geometry" />
        <meshStandardMaterial
          color={STONE_COLORS[stone.tone % STONE_COLORS.length]}
          map={stoneTexture}
          roughness={0.9}
          metalness={0}
          emissive={selectedStone === stone.id ? '#293a2d' : '#000000'}
          emissiveIntensity={selectedStone === stone.id ? 0.18 : 0}
        />
      </mesh>
    </RigidBody>
  );
}

function RakeSurface({ stones, setStones, tool, rakeStyle, frozen, selectedStone, setSelectedStone, surface, historyRef, activeStrokeRef, sandEditedRef, redraw, stampSandFootprint, onRakeSound, onStoneImpact }) {
  const interactionRef = useRef({ mode: null, pointerId: null, stoneId: null, lastPoint: null, lastScreenX: 0 });
  const isRakingRef = useRef(false);
  const activeRakeRef = useRef(null);
  const lastRakeMoveTimeRef = useRef(0);

  const finishInteraction = (event) => {
    const interaction = interactionRef.current;
    if (interaction.pointerId !== event.pointerId) return;
    isRakingRef.current = false;
    if (interaction.mode === 'rake' && activeStrokeRef.current) {
      if (activeStrokeRef.current.points.length > 1) historyRef.current.push(activeStrokeRef.current);
      activeStrokeRef.current = null;
      redraw();
      onRakeSound(0);
    }
    interactionRef.current = { mode: null, pointerId: null, stoneId: null, lastPoint: null, lastScreenX: 0 };
    if (activeRakeRef.current) activeRakeRef.current.visible = false;
    if (event.nativeEvent.isTrusted) {
      try { event.target.releasePointerCapture(event.pointerId); } catch { /* The browser may already have released capture. */ }
    }
  };

  const startRake = (event) => {
    isRakingRef.current = false;
    if (frozen) return;
    if (tool !== 'rake') {
      setSelectedStone(null);
      return;
    }
    event.stopPropagation();
    if (!event.uv) return;
    isRakingRef.current = true;
    const point = toTexturePoint(event.uv);
    interactionRef.current = { mode: 'rake', pointerId: event.pointerId, stoneId: null, lastPoint: point, lastScreenX: 0 };
    lastRakeMoveTimeRef.current = event.nativeEvent.timeStamp;
    activeStrokeRef.current = { style: rakeStyle, points: [point] };
    sandEditedRef.current = true;
    redraw(activeStrokeRef.current);
    setSelectedStone(null);
    if (activeRakeRef.current) {
      activeRakeRef.current.position.set(event.point.x, 0.06, event.point.z);
      activeRakeRef.current.visible = true;
    }
    if (event.nativeEvent.isTrusted) {
      try { event.target.setPointerCapture(event.pointerId); } catch { /* The canvas can still handle the pointer without capture. */ }
    }
  };

  const rakeMove = (event) => {
    const interaction = interactionRef.current;
    if (!event.uv) return;
    if (activeRakeRef.current) {
      activeRakeRef.current.position.set(event.point.x, 0.06, event.point.z);
      activeRakeRef.current.visible = !frozen && tool === 'rake';
    }
    if (frozen || tool !== 'rake' || !isRakingRef.current || interaction.mode !== 'rake' || interaction.pointerId !== event.pointerId || !activeStrokeRef.current) return;
    const point = toTexturePoint(event.uv);
    const last = interaction.lastPoint;
    if (last && Math.hypot(point.x - last.x, point.y - last.y) >= 1) {
      activeStrokeRef.current.points.push(point);
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      if (activeRakeRef.current) activeRakeRef.current.rotation.y = Math.atan2(dx, dy);
      const now = event.nativeEvent.timeStamp;
      const elapsed = THREE.MathUtils.clamp((now - lastRakeMoveTimeRef.current) / 1000, 0.008, 0.12);
      onRakeSound(Math.hypot(dx, dy) / elapsed);
      lastRakeMoveTimeRef.current = now;
      interaction.lastPoint = point;
    }
    redraw(activeStrokeRef.current);
  };

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        onPointerDown={startRake}
        onPointerMove={rakeMove}
        onPointerUp={finishInteraction}
        onPointerCancel={finishInteraction}
        onPointerOut={() => {
          if (!isRakingRef.current && activeRakeRef.current) activeRakeRef.current.visible = false;
        }}
      >
        <planeGeometry args={[BOARD_WIDTH, BOARD_DEPTH, 128, 128]} />
        <meshStandardMaterial
          color="#ffffff"
          map={surface.sandColorTexture}
          roughness={1}
          bumpMap={surface.texture}
          bumpScale={0.24}
          displacementMap={surface.texture}
          displacementScale={0.028}
        />
      </mesh>

      <group ref={activeRakeRef} visible={false}>
        <MiniatureRake style={rakeStyle} hovering />
      </group>

      {stones.map((stone) => (
        <StoneBody
          key={stone.id}
          stone={stone}
          stoneTexture={surface.stoneTexture}
          selectedStone={selectedStone}
          setSelectedStone={setSelectedStone}
          tool={tool}
          frozen={frozen}
          onSettle={(id, transform) => setStones((current) => current.map((item) => item.id === id ? { ...item, ...transform } : item))}
          onSandImpact={stampSandFootprint}
          onStoneImpact={onStoneImpact}
        />
      ))}
    </group>
  );
}

function MiniatureRake({ style, hovering = false }) {
  const profile = RAKE_PROFILES[style] ?? RAKE_PROFILES.classic;
  const handleLength = hovering ? 0.86 : 1.1;
  const headWidth = style === 'leveler'
    ? 0.92
    : style === 'fine'
      ? (hovering ? 0.82 : 1)
      : style === 'wide'
        ? 0.68
        : (hovering ? 0.66 : 0.82);
  const toothCount = profile.prongs === 1 ? 2 : Math.min(profile.prongs, 11);
  const handleMaterial = <meshStandardMaterial color="#805331" roughness={0.86} />;
  const headMaterial = <meshStandardMaterial color="#a7794f" roughness={0.88} />;
  return (
    <group>
      <mesh position={[0, 0.075, handleLength * 0.45]} rotation={[Math.PI / 2, 0, 0]} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.025, 0.035, handleLength, 8]} />
        {handleMaterial}
      </mesh>
      <mesh position={[0, 0.045, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[headWidth, 0.07, 0.1]} />
        {headMaterial}
      </mesh>
      {Array.from({ length: toothCount }, (_, index) => {
        const gap = headWidth * 0.82 / Math.max(1, toothCount - 1);
        const x = (index - (toothCount - 1) / 2) * gap;
        return (
          <mesh key={index} position={[x, -0.005, 0]} castShadow raycast={() => null}>
            <cylinderGeometry args={[0.012, 0.009, 0.12, 6]} />
            <meshStandardMaterial color="#9a7048" roughness={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}

function WoodDeck({ texture }) {
  return (
    <group>
      <mesh position={[0, -0.36, 0]} receiveShadow>
        <boxGeometry args={[22, 0.12, 19]} />
        <meshStandardMaterial color="#dfb78e" map={texture} roughness={0.9} />
      </mesh>
      {Array.from({ length: 9 }, (_, index) => {
        const x = -8 + index * 2;
        return (
          <mesh key={index} position={[x, -0.273, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.96, 0.025, 18.8]} />
            <meshStandardMaterial color={index % 2 ? '#e2bb91' : '#d8ad81'} map={texture} roughness={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}

function SandboxFrame({ texture }) {
  const width = BOARD_WIDTH + 0.42;
  const depth = BOARD_DEPTH + 0.42;
  const railHeight = 0.44;
  const railWidth = 0.3;
  const wood = <meshStandardMaterial color="#e3bd95" map={texture} roughness={0.88} />;
  return (
    <group>
      <RoundedBox args={[width, railHeight, railWidth]} radius={0.055} smoothness={3} position={[0, -0.04, -depth / 2]} castShadow receiveShadow>
        {wood}
      </RoundedBox>
      <RoundedBox args={[width, railHeight, railWidth]} radius={0.055} smoothness={3} position={[0, -0.04, depth / 2]} castShadow receiveShadow>
        {wood}
      </RoundedBox>
      <RoundedBox args={[railWidth, railHeight, BOARD_DEPTH]} radius={0.055} smoothness={3} position={[-width / 2, -0.04, 0]} castShadow receiveShadow>
        {wood}
      </RoundedBox>
      <RoundedBox args={[railWidth, railHeight, BOARD_DEPTH]} radius={0.055} smoothness={3} position={[width / 2, -0.04, 0]} castShadow receiveShadow>
        {wood}
      </RoundedBox>
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
        <group key={`${sx}-${sz}`} position={[sx * (width / 2 - 0.13), 0.187, sz * (depth / 2 - 0.13)]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.052, 0.052, 0.018, 16]} />
            <meshStandardMaterial color="#c09161" roughness={0.8} />
          </mesh>
          <mesh position={[0, -0.065, 0]} castShadow>
            <boxGeometry args={[0.14, 0.11, 0.025]} />
            <meshStandardMaterial color="#805438" map={texture} roughness={0.9} />
          </mesh>
        </group>
      )))}
    </group>
  );
}

function TableRakes({ activeStyle }) {
  const rakeStyles = ['classic', 'wide', 'fine', 'leveler'];
  return (
    <group>
      {rakeStyles.map((style, index) => (
        <group key={style} position={[-3.6 + index * 2.35, -0.195, -4.75]} rotation={[0, Math.PI / 2, 0]}>
          <MiniatureRake style={style} />
          {style === activeStyle && <mesh position={[0, 0.012, 0.5]}>
            <sphereGeometry args={[0.07, 12, 8]} />
            <meshBasicMaterial color="#d8b47b" />
          </mesh>}
        </group>
      ))}
    </group>
  );
}

function MossAndGrass() {
  const clumps = Array.from({ length: 8 }, (_, index) => ({
    x: -4.6 + (index % 4) * 0.28,
    z: -2.75 + Math.floor(index / 4) * 0.3,
    scale: 0.14 + (index % 3) * 0.035,
  }));
  const blades = Array.from({ length: 22 }, (_, index) => {
    const angle = index * 2.399;
    return {
      x: -4.15 + Math.cos(angle) * (0.14 + (index % 4) * 0.035),
      z: -2.45 + Math.sin(angle) * (0.12 + (index % 3) * 0.04),
      height: 0.28 + (index % 5) * 0.07,
      rotation: angle,
    };
  });
  return (
    <group>
      {clumps.map((moss, index) => (
        <mesh key={`moss-${index}`} position={[moss.x, 0.13, moss.z]} scale={[moss.scale * 1.5, moss.scale * 0.5, moss.scale]} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color={index % 3 ? '#64764e' : '#788454'} roughness={1} />
        </mesh>
      ))}
      {blades.map((blade, index) => (
        <mesh key={`grass-${index}`} position={[blade.x, blade.height / 2 + 0.1, blade.z]} rotation={[Math.sin(blade.rotation) * 0.2, blade.rotation, Math.cos(blade.rotation) * 0.18]} castShadow>
          <coneGeometry args={[0.025, blade.height, 5]} />
          <meshStandardMaterial color={index % 3 ? '#74804d' : '#a29c61'} roughness={0.92} />
        </mesh>
      ))}
      {[-4.65, -3.75].map((x, index) => (
        <mesh key={`accent-rock-${index}`} position={[x, 0.18, -2.25]} scale={[0.22, 0.15, 0.18]} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 2]} />
          <meshStandardMaterial color={index ? '#777873' : '#615d55'} roughness={0.94} />
        </mesh>
      ))}
    </group>
  );
}

function BonsaiTree() {
  const trunk = useMemo(() => {
    const points = [
      new THREE.Vector3(0, 0.35, 0),
      new THREE.Vector3(-0.12, 0.72, 0.02),
      new THREE.Vector3(-0.02, 1.04, 0.02),
      new THREE.Vector3(0.19, 1.28, 0),
      new THREE.Vector3(0.23, 1.5, -0.02),
    ];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, 0.075, 8, false);
  }, []);
  const branches = [
    { start: [-0.06, 0.83, 0], end: [-0.5, 1.12, 0.02], radius: 0.034 },
    { start: [0.05, 1.03, 0.01], end: [0.52, 1.3, 0.02], radius: 0.03 },
    { start: [0.15, 1.22, 0], end: [-0.22, 1.46, -0.04], radius: 0.025 },
    { start: [0.2, 1.38, -0.02], end: [0.55, 1.58, -0.04], radius: 0.022 },
  ];
  const canopies = [
    [-0.48, 1.23, 0.02, 0.34],
    [0.5, 1.42, 0.04, 0.35],
    [-0.14, 1.57, -0.06, 0.37],
    [0.53, 1.74, -0.04, 0.29],
    [0.17, 1.91, 0.02, 0.32],
    [-0.52, 1.49, -0.07, 0.24],
  ];
  return (
    <group position={[4.18, 0, -2.38]}>
      <mesh position={[0, 0.19, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.67, 0.24, 32]} />
        <meshStandardMaterial color="#53615f" roughness={0.42} metalness={0.02} />
      </mesh>
      <mesh position={[0, 0.325, 0]} receiveShadow>
        <cylinderGeometry args={[0.55, 0.55, 0.04, 32]} />
        <meshStandardMaterial color="#403328" roughness={1} />
      </mesh>
      <mesh castShadow>
        <primitive object={trunk} attach="geometry" />
        <meshStandardMaterial color="#59402e" roughness={0.96} />
      </mesh>
      {branches.map((branch, index) => {
        const start = new THREE.Vector3(...branch.start);
        const end = new THREE.Vector3(...branch.end);
        const direction = end.clone().sub(start);
        return (
          <mesh key={`branch-${index}`} position={start.clone().add(end).multiplyScalar(0.5)} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize())} castShadow>
            <cylinderGeometry args={[branch.radius * 0.6, branch.radius, direction.length(), 7]} />
            <meshStandardMaterial color="#604731" roughness={0.96} />
          </mesh>
        );
      })}
      {canopies.map(([x, y, z, scale], index) => (
        <group key={`canopy-${index}`} position={[x, y, z]}>
          <mesh scale={[scale * 1.1, scale * 0.62, scale * 0.94]} castShadow receiveShadow>
            <icosahedronGeometry args={[1, 1]} />
            <meshStandardMaterial color={['#526b43', '#667a4c', '#748653'][index % 3]} roughness={0.92} />
          </mesh>
          {Array.from({ length: 5 }, (_, leaf) => {
            const angle = (leaf / 5) * Math.PI * 2 + index * 0.65;
            return (
              <mesh key={leaf} position={[Math.cos(angle) * scale * 0.32, Math.sin(leaf * 3.1) * scale * 0.17, Math.sin(angle) * scale * 0.32]} scale={[scale * 0.45, scale * 0.29, scale * 0.4]} castShadow receiveShadow>
                <icosahedronGeometry args={[1, 1]} />
                <meshStandardMaterial color={['#596f45', '#6d804d', '#829052'][leaf % 3]} roughness={0.95} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
}

function Sunlight({ frozen, preset }) {
  const lightRef = useRef();
  const settings = {
    sunrise: { color: '#ffd49a', intensity: 2.7, position: [-7, 7.5, 5] },
    dusk: { color: '#a9bee8', intensity: 1.35, position: [6, 8, -4] },
    lantern: { color: '#9aa9ce', intensity: 0.48, position: [-6, 8, 2] },
  }[preset] ?? { color: '#ffd49a', intensity: 2.7, position: [-7, 7.5, 5] };
  useFrame(({ clock }) => {
    if (!frozen || !lightRef.current) return;
    const time = clock.elapsedTime * 0.08;
    lightRef.current.position.x = settings.position[0] + Math.sin(time) * 1.2;
    lightRef.current.position.z = settings.position[2] + Math.cos(time) * 1.2;
  });
  return (
    <directionalLight
      ref={lightRef}
      color={settings.color}
      intensity={settings.intensity}
      position={settings.position}
      castShadow
      shadow-mapSize-width={2048}
      shadow-mapSize-height={2048}
      shadow-camera-left={-11}
      shadow-camera-right={11}
      shadow-camera-top={11}
      shadow-camera-bottom={-11}
      shadow-bias={-0.00008}
      shadow-normalBias={0.025}
    />
  );
}

function LanternLight({ intensity }) {
  const lightRef = useRef();
  const glowRef = useRef();
  useFrame(({ clock }) => {
    const flicker = 0.94 + Math.sin(clock.elapsedTime * 7.1) * 0.035 + Math.sin(clock.elapsedTime * 13.7) * 0.02;
    if (lightRef.current) lightRef.current.intensity = intensity * flicker;
    if (glowRef.current) glowRef.current.material.emissiveIntensity = 1.5 * flicker;
  });
  return (
    <group position={[6.7, -0.12, 3.3]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.18, 0.2, 0.24, 12]} />
        <meshStandardMaterial color="#69472e" roughness={0.92} />
      </mesh>
      <mesh ref={glowRef} position={[0, 0.24, 0]}>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshStandardMaterial color="#ffbd68" emissive="#ff982e" emissiveIntensity={1.5} roughness={0.35} />
      </mesh>
      <pointLight ref={lightRef} position={[0, 0.28, 0]} color="#ffb454" intensity={intensity} distance={10} decay={2} />
    </group>
  );
}

function ResponsiveCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const isNarrow = size.width < 600;
    camera.position.set(0, isNarrow ? 30 : 14, isNarrow ? 19.2 : 8.5);
    camera.fov = size.width < 600 ? 44 : 36;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera, size.width]);
  return null;
}

function GardenContents(props) {
  const { frozen, rakeStyle, surface, lightingPreset, lanternIntensity } = props;
  return (
    <>
      <ResponsiveCamera />
      <color attach="background" args={[lightingPreset === 'sunrise' ? '#6d5a48' : lightingPreset === 'dusk' ? '#454c5a' : '#27252a']} />
      <fog attach="fog" args={[lightingPreset === 'sunrise' ? '#6d5a48' : lightingPreset === 'dusk' ? '#454c5a' : '#27252a', 24, 52]} />
      <hemisphereLight
        color={lightingPreset === 'dusk' ? '#aab8d5' : lightingPreset === 'lantern' ? '#6d6876' : '#ffedcf'}
        groundColor={lightingPreset === 'dusk' ? '#323b4c' : '#43382d'}
        intensity={lightingPreset === 'sunrise' ? 1.15 : lightingPreset === 'dusk' ? 0.7 : 0.35}
      />
      <ambientLight color={lightingPreset === 'dusk' ? '#a9b9dc' : '#f3d9b5'} intensity={lightingPreset === 'sunrise' ? 0.3 : lightingPreset === 'dusk' ? 0.36 : 0.12} />
      <Sunlight frozen={frozen} preset={lightingPreset} />
      <WoodDeck texture={surface.woodTexture} />
      <SandboxFrame texture={surface.woodTexture} />
      <Physics gravity={[0, -3.2, 0]} timeStep="vary" numSolverIterations={8} numAdditionalFrictionIterations={4} colliders={false}>
        <RigidBody type="fixed" colliders={false} position={[0, -0.1, 0]} userData={{ kind: 'sand' }}>
          <CuboidCollider args={[BOARD_WIDTH / 2, 0.1, BOARD_DEPTH / 2]} friction={1.8} restitution={0.015} userData={{ kind: 'sand' }} />
        </RigidBody>
        <RigidBody type="fixed" colliders={false} position={[0, -0.04, 0]} userData={{ kind: 'frame' }}>
          <CuboidCollider args={[0.15, 0.22, BOARD_DEPTH / 2]} position={[-BOARD_WIDTH / 2 - 0.12, 0, 0]} friction={1.5} restitution={0.01} />
          <CuboidCollider args={[0.15, 0.22, BOARD_DEPTH / 2]} position={[BOARD_WIDTH / 2 + 0.12, 0, 0]} friction={1.5} restitution={0.01} />
          <CuboidCollider args={[BOARD_WIDTH / 2, 0.22, 0.15]} position={[0, 0, -BOARD_DEPTH / 2 - 0.12]} friction={1.5} restitution={0.01} />
          <CuboidCollider args={[BOARD_WIDTH / 2, 0.22, 0.15]} position={[0, 0, BOARD_DEPTH / 2 + 0.12]} friction={1.5} restitution={0.01} />
        </RigidBody>
        <RakeSurface {...props} />
      </Physics>
      <MossAndGrass />
      <BonsaiTree />
      <TableRakes activeStyle={rakeStyle} />
      <ContactShadows position={[0, -0.245, 0]} scale={17} opacity={0.48} blur={2.5} far={4} />
      {lightingPreset === 'lantern' && <LanternLight intensity={lanternIntensity} />}
      {frozen && <Sparkles count={25} scale={[10.8, 2.8, 6.5]} position={[0, 1.5, 0]} size={2} speed={0.15} opacity={0.22} color="#fff2cf" />}
    </>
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
  lightingPreset = 'sunrise',
  lanternIntensity = 5,
  onRakeSound = () => {},
  onStoneImpact = () => {},
}) {
  const historyRef = useRef([]);
  const activeStrokeRef = useRef(null);
  const sandEditedRef = useRef(false);
  const sandFootprintsRef = useRef([]);
  const surface = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = TEXTURE_WIDTH;
    canvas.height = TEXTURE_HEIGHT;
    const context = canvas.getContext('2d');
    prepareSandCanvas(context, canvas);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 4;
    const woodTexture = createWoodTexture();
    const stoneTexture = createStoneTexture();
    const sandColorTexture = createSandColorTexture();
    woodTexture.anisotropy = 4;
    stoneTexture.anisotropy = 4;
    return { canvas, context, texture, woodTexture, stoneTexture, sandColorTexture };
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
    sandFootprintsRef.current.forEach((footprint) => drawSandFootprint(context, footprint));
    historyRef.current.forEach((stroke) => drawRakeStroke(context, stroke));
    if (activeStroke) drawRakeStroke(context, activeStroke);
    // This texture is both the bump and displacement map, so mark it dirty on
    // every redraw (including each active rake stroke) to refresh both effects.
    texture.needsUpdate = true;
  }, [surface]);

  const stampSandFootprint = useCallback((x, z, radius) => {
    const footprint = {
      x: ((x + BOARD_WIDTH / 2) / BOARD_WIDTH) * TEXTURE_WIDTH,
      y: ((z + BOARD_DEPTH / 2) / BOARD_DEPTH) * TEXTURE_HEIGHT,
      radiusX: THREE.MathUtils.clamp((radius / BOARD_WIDTH) * TEXTURE_WIDTH, 12, 100),
      radiusY: THREE.MathUtils.clamp((radius / BOARD_DEPTH) * TEXTURE_HEIGHT, 12, 100),
    };
    sandFootprintsRef.current.push(footprint);
    sandEditedRef.current = true;
    redraw();
  }, [redraw]);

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
      stampSandFootprint,
      thumbnail: (currentStones = []) => {
        const thumbnail = document.createElement('canvas');
        thumbnail.width = 360;
        thumbnail.height = 240;
        const context = thumbnail.getContext('2d');
        context.fillStyle = '#795a40';
        context.fillRect(0, 0, thumbnail.width, thumbnail.height);
        context.drawImage(surface.sandColorTexture.image, 18, 18, 324, 204);
        context.save();
        context.translate(18, 18);
        context.scale(324 / TEXTURE_WIDTH, 204 / TEXTURE_HEIGHT);
        sandFootprintsRef.current.forEach((footprint) => drawSandFootprint(context, footprint));
        historyRef.current.forEach((stroke) => drawRakeStroke(context, stroke));
        if (activeStrokeRef.current) drawRakeStroke(context, activeStrokeRef.current);
        context.restore();
        currentStones.forEach((stone) => {
          const x = 18 + ((stone.x + BOARD_WIDTH / 2) / BOARD_WIDTH) * 324;
          const y = 18 + ((stone.z + BOARD_DEPTH / 2) / BOARD_DEPTH) * 204;
          context.beginPath();
          context.ellipse(x, y, 8 * stone.scale, 5 * stone.scale, stone.rotation ?? 0, 0, Math.PI * 2);
          context.fillStyle = STONE_COLORS[stone.tone % STONE_COLORS.length];
          context.fill();
        });
        return thumbnail.toDataURL('image/jpeg', 0.78);
      },
      clear: () => {
        sandEditedRef.current = true;
        historyRef.current = [];
        activeStrokeRef.current = null;
        sandFootprintsRef.current = [];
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
  }, [sandApiRef, surface, stampSandFootprint]);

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
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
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
          stampSandFootprint={stampSandFootprint}
          onRakeSound={onRakeSound}
          onStoneImpact={onStoneImpact}
          surface={surface}
          historyRef={historyRef}
          activeStrokeRef={activeStrokeRef}
          sandEditedRef={sandEditedRef}
          redraw={redraw}
          lightingPreset={lightingPreset}
          lanternIntensity={lanternIntensity}
        />
      </Canvas>
    </div>
  );
}
