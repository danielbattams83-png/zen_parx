import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, RoundedBox, Sparkles, useGLTF, useTexture } from '@react-three/drei';
import { CuboidCollider, Physics, RigidBody, RoundCuboidCollider, useRapier } from '@react-three/rapier';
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
const STACK_PLANE = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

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

function createSandColorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext('2d');
  context.fillStyle = '#e4d4b5';
  context.fillRect(0, 0, canvas.width, canvas.height);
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

function drawSmoothPath(context, points, profile, tineOffset, surface = 'bump') {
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
  if (surface === 'color') {
    context.lineWidth = profile.lineWidth * 1.6;
    context.strokeStyle = 'rgba(117, 91, 61, 0.3)';
    context.stroke();
    return;
  }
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

function drawRakeStroke(context, stroke, surface = 'bump') {
  const profile = RAKE_PROFILES[stroke.style] ?? RAKE_PROFILES.classic;
  const points = stroke.points;
  if (!points.length) return;
  if (points.length === 1) {
    for (let tine = 0; tine < profile.prongs; tine += 1) {
      const offset = (tine - (profile.prongs - 1) / 2) * profile.gap;
      context.beginPath();
      context.arc(points[0].x, points[0].y + offset, Math.max(2, profile.lineWidth * 0.7), 0, Math.PI * 2);
      context.fillStyle = surface === 'bump' ? 'rgba(30, 22, 14, 0.88)' : 'rgba(112, 87, 58, 0.3)';
      context.fill();
    }
    return;
  }
  context.save();
  for (let tine = 0; tine < profile.prongs; tine += 1) {
    const offset = (tine - (profile.prongs - 1) / 2) * profile.gap;
    drawSmoothPath(context, points, profile, offset, surface);
  }
  context.restore();
}

function drawRakeSegment(surface, stroke) {
  drawRakeStroke(surface.context, stroke, 'bump');
  drawRakeStroke(surface.sandColorTexture.image.getContext('2d'), stroke, 'color');
  surface.texture.needsUpdate = true;
  surface.sandColorTexture.needsUpdate = true;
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

function keepStoneApart(x, z, y, stone, otherStones) {
  let nextX = x;
  let nextZ = z;
  for (let pass = 0; pass < 3; pass += 1) {
    for (const other of otherStones) {
      const otherY = other.y ?? 0.31 * other.scale;
      if (Math.abs(y - otherY) > (stone.scale + other.scale) * 0.34) continue;
      const dx = nextX - other.x;
      const dz = nextZ - other.z;
      const distance = Math.hypot(dx, dz);
      const minimum = (stone.scale + other.scale) * 0.62;
      if (distance >= minimum) continue;
      const directionX = distance > 0.001 ? dx / distance : 1;
      const directionZ = distance > 0.001 ? dz / distance : 0;
      nextX = other.x + directionX * minimum;
      nextZ = other.z + directionZ * minimum;
    }
    nextX = THREE.MathUtils.clamp(nextX, -BOARD_WIDTH / 2 + 0.65 * stone.scale, BOARD_WIDTH / 2 - 0.65 * stone.scale);
    nextZ = THREE.MathUtils.clamp(nextZ, -BOARD_DEPTH / 2 + 0.5 * stone.scale, BOARD_DEPTH / 2 - 0.5 * stone.scale);
  }
  return { x: nextX, z: nextZ };
}

function StoneBody({ stone, otherStones, stoneMaps, selectedStone, setSelectedStone, tool, frozen, onSettle, onSandImpact, onStoneImpact }) {
  const bodyRef = useRef(null);
  const colliderRef = useRef(null);
  const indicatorRef = useRef(null);
  const draggingRef = useRef(false);
  const targetRef = useRef(new THREE.Vector3());
  const smoothPositionRef = useRef(new THREE.Vector3());
  const offsetRef = useRef(new THREE.Vector3());
  const stacking = tool === 'stack';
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

  useEffect(() => {
    if (!bodyRef.current || draggingRef.current) return;
    bodyRef.current.setBodyType(stacking ? rapier.RigidBodyType.Dynamic : rapier.RigidBodyType.KinematicPositionBased, true);
    bodyRef.current.setGravityScale(stacking ? 0.2 : 0, true);
    bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true);
    colliderRef.current?.setSensor(false);
  }, [stacking, rapier]);

  useEffect(() => {
    if (!bodyRef.current) return;
    bodyRef.current.setTranslation({ x: position[0], y: position[1], z: position[2] }, true);
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...initialRotation));
    bodyRef.current.setRotation(rotation, true);
  }, [stone.x, stone.y, stone.z, stone.rotation, stone.quaternion?.x, stone.quaternion?.y, stone.quaternion?.z, stone.quaternion?.w]);

  useFrame((_, delta) => {
    if (indicatorRef.current) indicatorRef.current.visible = draggingRef.current && stacking;
    if (!draggingRef.current || !bodyRef.current) return;
    const alpha = 1 - Math.exp(-22 * Math.min(delta, 0.05));
    smoothPositionRef.current.lerp(targetRef.current, alpha);
    bodyRef.current.setNextKinematicTranslation(smoothPositionRef.current);
  });

  const pickUp = (event) => {
    if (frozen || (tool !== 'move' && tool !== 'stack') || !bodyRef.current) {
      if (tool === 'rake') event.stopPropagation();
      return;
    }
    event.stopPropagation();
    const pointerPoint = new THREE.Vector3();
    if (!event.ray.intersectPlane(stacking ? STACK_PLANE : GROUND_PLANE, pointerPoint)) return;
    const current = bodyRef.current.translation();
    if (stacking) offsetRef.current.set(current.x - pointerPoint.x, current.y - pointerPoint.y, 0);
    else offsetRef.current.set(current.x - pointerPoint.x, 0, current.z - pointerPoint.z);
    targetRef.current.set(current.x, stacking ? current.y : 0.31 * scale, stacking ? 0 : current.z);
    smoothPositionRef.current.copy(targetRef.current);
    draggingRef.current = true;
    bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setAngvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
    bodyRef.current.setGravityScale(0, true);
    colliderRef.current?.setSensor(true);
    if (!stacking) {
      bodyRef.current.setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, stone.rotation ?? 0, 0)), true);
    }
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
    const pointerPoint = new THREE.Vector3();
    if (!event.ray.intersectPlane(stacking ? STACK_PLANE : GROUND_PLANE, pointerPoint)) return;
    if (stacking) {
      targetRef.current.set(
        THREE.MathUtils.clamp(pointerPoint.x + offsetRef.current.x, -5.15, 5.15),
        THREE.MathUtils.clamp(pointerPoint.y + offsetRef.current.y, 0.31 * scale, 5.5),
        0,
      );
    } else {
      const separated = keepStoneApart(
        pointerPoint.x + offsetRef.current.x,
        pointerPoint.z + offsetRef.current.z,
        0.31 * scale,
        stone,
        otherStones,
      );
      targetRef.current.set(separated.x, 0.31 * scale, separated.z);
    }
  };

  const drop = (event) => {
    if (!draggingRef.current || !bodyRef.current) return;
    event.stopPropagation();
    draggingRef.current = false;
    bodyRef.current.setTranslation(targetRef.current, true);
    colliderRef.current?.setSensor(false);
    bodyRef.current.setBodyType(stacking ? rapier.RigidBodyType.Dynamic : rapier.RigidBodyType.KinematicPositionBased, true);
    bodyRef.current.setGravityScale(stacking ? 0.2 : 0, true);
    bodyRef.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
    bodyRef.current.setAngvel({ x: 0, y: 0, z: stacking ? (Math.random() - 0.5) * 0.12 : 0 }, true);
    bodyRef.current.wakeUp();
    onSettle(stone.id, {
      x: targetRef.current.x,
      y: targetRef.current.y,
      z: targetRef.current.z,
      stackRole: stacking ? (stone.stackRole === 'base' ? 'base' : 'stacked') : 'garden',
    });
    if (!stacking) onSandImpact(targetRef.current.x, targetRef.current.z, 0.36 * scale);
    if (event.nativeEvent.isTrusted) {
      try { event.target.releasePointerCapture(event.pointerId); } catch { /* Capture may already be released. */ }
    }
    window.setTimeout(saveTransform, 1200);
  };

  const collision = ({ other }) => {
    if (draggingRef.current) return;
    const otherData = other.rigidBodyObject?.userData ?? other.colliderObject?.userData ?? other.rigidBody?.userData ?? {};
    if (otherData.kind === 'sand' && stacking) {
      const p = bodyRef.current?.translation();
      if (p) onSandImpact(p.x, p.z, 0.36 * scale);
    } else if (otherData.kind === 'stone' && stacking) {
      onStoneImpact();
    }
  };

  return (
    <RigidBody
      ref={bodyRef}
      type={stacking ? 'dynamic' : 'kinematicPosition'}
      colliders={false}
      position={position}
      rotation={initialRotation}
      linearDamping={stacking ? 4.5 : 0}
      angularDamping={stacking ? 4.5 : 0}
      gravityScale={stacking ? 0.2 : 0}
      canSleep
      ccd
      userData={{ kind: 'stone', id: stone.id }}
      onCollisionEnter={collision}
      onSleep={saveTransform}
    >
      <RoundCuboidCollider ref={colliderRef} args={[0.58 * scale, 0.3 * scale, 0.43 * scale, 0.06 * scale]} friction={1.3} restitution={0} />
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
          map={stoneMaps.color}
          normalMap={stoneMaps.normal}
          roughnessMap={stoneMaps.roughness}
          roughness={0.9}
          metalness={0}
          emissive={selectedStone === stone.id ? '#293a2d' : '#000000'}
          emissiveIntensity={selectedStone === stone.id ? 0.18 : 0}
        />
      </mesh>
      <mesh ref={indicatorRef} position={[0, -0.34 * scale, 0]} renderOrder={3} raycast={() => null}>
        <planeGeometry args={[1.2 * scale, 0.11 * scale]} />
        <meshBasicMaterial color="#fff1c9" transparent opacity={0.32} depthWrite={false} />
      </mesh>
    </RigidBody>
  );
}

function RakeSurface({ stones, setStones, tool, rakeStyle, frozen, selectedStone, setSelectedStone, surface, sandMaps, stoneMaps, historyRef, activeStrokeRef, sandEditedRef, redraw, stampSandFootprint, onRakeSound, onStoneImpact }) {
  const interactionRef = useRef({ mode: null, pointerId: null, stoneId: null, lastPoint: null, lastScreenX: 0 });
  const isRakingRef = useRef(false);
  const activeRakeRef = useRef(null);
  const rakeTargetRef = useRef({ position: new THREE.Vector3(), rotation: 0 });
  const lastRakeMoveTimeRef = useRef(0);

  useFrame((_, delta) => {
    const rake = activeRakeRef.current;
    if (!rake) return;
    const alpha = 1 - Math.exp(-24 * Math.min(delta, 0.05));
    rake.position.lerp(rakeTargetRef.current.position, alpha);
    const angleDelta = THREE.MathUtils.euclideanModulo(
      rakeTargetRef.current.rotation - rake.rotation.y + Math.PI,
      Math.PI * 2,
    ) - Math.PI;
    rake.rotation.y += angleDelta * alpha;
  });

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
      rakeTargetRef.current.position.set(event.point.x, 0.06, event.point.z);
      rakeTargetRef.current.rotation = 0;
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
      rakeTargetRef.current.position.set(event.point.x, 0.06, event.point.z);
      activeRakeRef.current.visible = !frozen && tool === 'rake';
    }
    if (frozen || tool !== 'rake' || !isRakingRef.current || interaction.mode !== 'rake' || interaction.pointerId !== event.pointerId || !activeStrokeRef.current) return;
    const point = toTexturePoint(event.uv);
    const last = interaction.lastPoint;
    if (last && Math.hypot(point.x - last.x, point.y - last.y) >= 1) {
      const distance = Math.hypot(point.x - last.x, point.y - last.y);
      const steps = Math.max(1, Math.ceil(distance / 3));
      const segmentPoints = [last];
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps;
        const interpolated = { x: last.x + (point.x - last.x) * t, y: last.y + (point.y - last.y) * t };
        activeStrokeRef.current.points.push(interpolated);
        segmentPoints.push(interpolated);
      }
      drawRakeSegment(surface, { style: activeStrokeRef.current.style, points: segmentPoints });
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      rakeTargetRef.current.rotation = Math.atan2(dx, dy);
      const now = event.nativeEvent.timeStamp;
      const elapsed = THREE.MathUtils.clamp((now - lastRakeMoveTimeRef.current) / 1000, 0.008, 0.12);
      onRakeSound(Math.hypot(dx, dy) / elapsed);
      lastRakeMoveTimeRef.current = now;
      interaction.lastPoint = point;
    }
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
          bumpScale={0.35}
          normalMap={sandMaps.normal}
          roughnessMap={sandMaps.roughness}
          displacementMap={surface.texture}
          displacementScale={0.028}
        />
      </mesh>

      <group ref={activeRakeRef} visible={false} raycast={() => null}>
        <MiniatureRake style={rakeStyle} hovering />
      </group>

      {stones.map((stone) => (
        <StoneBody
          key={stone.id}
          stone={stone}
          otherStones={stones.filter((other) => other.id !== stone.id)}
          stoneMaps={stoneMaps}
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
    <group raycast={() => null}>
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

function WoodDeck({ maps }) {
  return (
    <group>
      <mesh position={[0, -0.36, 0]} receiveShadow>
        <boxGeometry args={[22, 0.12, 19]} />
        <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />
      </mesh>
      {Array.from({ length: 9 }, (_, index) => {
        const x = -8 + index * 2;
        return (
          <mesh key={index} position={[x, -0.273, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.96, 0.025, 18.8]} />
          <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />
          </mesh>
        );
      })}
    </group>
  );
}

function SandboxFrame({ maps }) {
  const width = BOARD_WIDTH + 0.42;
  const depth = BOARD_DEPTH + 0.42;
  const railHeight = 0.44;
  const railWidth = 0.3;
  const wood = <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />;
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
            <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />
          </mesh>
        </group>
      )))}
    </group>
  );
}

function StackTray({ maps }) {
  return (
    <RigidBody type="fixed" colliders={false} position={[-3, 0, 0]} userData={{ kind: 'tray' }}>
      <CuboidCollider args={[2.75, 0.02, 0.62]} position={[0, 0.02, 0]} friction={1.3} restitution={0} />
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow raycast={() => null}>
        <boxGeometry args={[5.5, 0.04, 1.24]} />
        <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, 0.1, side * 0.59]} castShadow receiveShadow raycast={() => null}>
          <boxGeometry args={[5.5, 0.14, 0.06]} />
          <meshStandardMaterial map={maps.color} normalMap={maps.normal} roughnessMap={maps.roughness} roughness={1} />
        </mesh>
      ))}
    </RigidBody>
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
  return (
    <group>
      {Array.from({ length: 8 }, (_, index) => (
        <AssetModel
          key={`moss-${index}`}
          url="/models/moss.glb"
          position={[-4.6 + (index % 4) * 0.28, 0, -2.75 + Math.floor(index / 4) * 0.3]}
          targetHeight={0.42}
        />
      ))}
    </group>
  );
}

function AssetModel({ url, position, targetHeight }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = targetHeight / Math.max(size.y, 0.001);
    clone.scale.setScalar(scale);
    clone.position.y = -bounds.min.y * scale;
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return clone;
  }, [scene, targetHeight]);
  return <primitive object={model} position={position} />;
}

function BonsaiTree() {
  return <AssetModel url="/models/bonsai.glb" position={[4.18, 0, -2.38]} targetHeight={2.3} />;
}

function Sunlight({ frozen, preset }) {
  const lightRef = useRef();
  const settings = {
    sunrise: { color: '#ffd49a', intensity: 2.7, position: [8, 5, 6] },
    dusk: { color: '#a9bee8', intensity: 1.35, position: [6, 5, -4] },
    lantern: { color: '#9aa9ce', intensity: 0.48, position: [-6, 5, 2] },
  }[preset] ?? { color: '#ffd49a', intensity: 2.7, position: [8, 5, 6] };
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

function ResponsiveCamera({ tool }) {
  const { camera, size } = useThree();
  const positionTargetRef = useRef(new THREE.Vector3(0, 14, 8.5));
  const lookTargetRef = useRef(new THREE.Vector3(0, 0, 0));
  const currentLookRef = useRef(new THREE.Vector3(0, 0, 0));

  useEffect(() => {
    const isNarrow = size.width < 600;
    if (tool === 'stack') {
      positionTargetRef.current.set(-1.7, isNarrow ? 5.9 : 4.5, isNarrow ? 27.5 : 15);
      lookTargetRef.current.set(-1.7, 1.8, 0);
      camera.fov = isNarrow ? 42 : 36;
    } else {
      positionTargetRef.current.set(0, isNarrow ? 30 : 14, isNarrow ? 19.2 : 8.5);
      lookTargetRef.current.set(0, 0, 0);
      camera.fov = isNarrow ? 44 : 36;
    }
    camera.updateProjectionMatrix();
  }, [camera, size.width, tool]);

  useFrame((_, delta) => {
    const alpha = 1 - Math.exp(-3.8 * Math.min(delta, 0.05));
    camera.position.lerp(positionTargetRef.current, alpha);
    currentLookRef.current.lerp(lookTargetRef.current, alpha);
    camera.lookAt(currentLookRef.current);
  });
  return null;
}

function GardenContents(props) {
  const { frozen, rakeStyle, surface, lightingPreset, lanternIntensity, initializeSandColor } = props;
  const [woodColor, woodNormal, woodRoughness, sandColor, sandNormal, sandRoughness, stoneColor, stoneNormal, stoneRoughness] = useTexture([
    '/textures/Wood/WoodFloor043_4K-JPG_Color.webp',
    '/textures/Wood/WoodFloor043_4K-JPG_NormalGL.webp',
    '/textures/Wood/WoodFloor043_4K-JPG_Roughness.webp',
    '/textures/Sand/Ground058_2K-JPG_Color.webp',
    '/textures/Sand/Ground058_2K-JPG_NormalGL.webp',
    '/textures/Sand/Ground058_2K-JPG_Roughness.webp',
    '/textures/Stone/Ground022_2K-JPG_Color.webp',
    '/textures/Stone/Ground022_2K-JPG_NormalGL.webp',
    '/textures/Stone/Ground022_2K-JPG_Roughness.webp',
  ]);
  const maps = useMemo(() => {
    const createSet = (color, normal, roughness, repeatX, repeatY) => {
      color.colorSpace = THREE.SRGBColorSpace;
      [color, normal, roughness].forEach((texture) => {
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeatX, repeatY);
        texture.anisotropy = 8;
      });
      return { color, normal, roughness };
    };
    return {
      wood: createSet(woodColor, woodNormal, woodRoughness, 3, 2),
      sand: createSet(sandColor, sandNormal, sandRoughness, 2, 2),
      stone: createSet(stoneColor, stoneNormal, stoneRoughness, 1, 1),
    };
  }, [woodColor, woodNormal, woodRoughness, sandColor, sandNormal, sandRoughness, stoneColor, stoneNormal, stoneRoughness]);
  useEffect(() => {
    initializeSandColor?.(sandColor.image);
  }, [sandColor, initializeSandColor]);
  return (
    <>
      <ResponsiveCamera tool={props.tool} />
      <color attach="background" args={[lightingPreset === 'sunrise' ? '#6d5a48' : lightingPreset === 'dusk' ? '#454c5a' : '#27252a']} />
      <fog attach="fog" args={[lightingPreset === 'sunrise' ? '#6d5a48' : lightingPreset === 'dusk' ? '#454c5a' : '#27252a', 24, 52]} />
      <hemisphereLight
        color={lightingPreset === 'dusk' ? '#aab8d5' : lightingPreset === 'lantern' ? '#6d6876' : '#ffedcf'}
        groundColor={lightingPreset === 'dusk' ? '#323b4c' : '#43382d'}
        intensity={lightingPreset === 'sunrise' ? 1.15 : lightingPreset === 'dusk' ? 0.7 : 0.35}
      />
      <ambientLight color={lightingPreset === 'dusk' ? '#a9b9dc' : '#f3d9b5'} intensity={lightingPreset === 'sunrise' ? 0.3 : lightingPreset === 'dusk' ? 0.36 : 0.12} />
      <Environment preset="sunset" environmentIntensity={0.6} />
      <Sunlight frozen={frozen} preset={lightingPreset} />
      <WoodDeck maps={maps.wood} />
      <SandboxFrame maps={maps.wood} />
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
        {props.tool === 'stack' && <StackTray maps={maps.wood} />}
        <RakeSurface {...props} sandMaps={maps.sand} stoneMaps={maps.stone} />
      </Physics>
      <MossAndGrass />
      <BonsaiTree />
      <TableRakes activeStyle={rakeStyle} />
      <ContactShadows position={[0, 0.01, 0]} scale={12} opacity={0.45} blur={1.8} far={2} />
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
    const sandColorTexture = createSandColorTexture();
    return { canvas, context, texture, sandColorTexture };
  }, []);
  const baseSandRef = useRef(null);
  const baseSandColorRef = useRef(null);

  useEffect(() => {
    const base = document.createElement('canvas');
    base.width = TEXTURE_WIDTH;
    base.height = TEXTURE_HEIGHT;
    base.getContext('2d').drawImage(surface.canvas, 0, 0);
    baseSandRef.current = base;
    const colorBase = document.createElement('canvas');
    colorBase.width = TEXTURE_WIDTH;
    colorBase.height = TEXTURE_HEIGHT;
    colorBase.getContext('2d').drawImage(surface.sandColorTexture.image, 0, 0);
    baseSandColorRef.current = colorBase;
  }, [surface]);

  const redraw = useCallback((activeStroke = null) => {
    const { canvas, context, texture, sandColorTexture } = surface;
    const colorCanvas = sandColorTexture.image;
    const colorContext = colorCanvas.getContext('2d');
    if (baseSandRef.current) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(baseSandRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      prepareSandCanvas(context, canvas);
    }
    if (baseSandColorRef.current) {
      colorContext.clearRect(0, 0, colorCanvas.width, colorCanvas.height);
      colorContext.drawImage(baseSandColorRef.current, 0, 0, colorCanvas.width, colorCanvas.height);
    }
    sandFootprintsRef.current.forEach((footprint) => drawSandFootprint(context, footprint));
    sandFootprintsRef.current.forEach((footprint) => drawSandFootprint(colorContext, footprint));
    historyRef.current.forEach((stroke) => {
      drawRakeStroke(context, stroke, 'bump');
      drawRakeStroke(colorContext, stroke, 'color');
    });
    if (activeStroke) {
      drawRakeStroke(context, activeStroke, 'bump');
      drawRakeStroke(colorContext, activeStroke, 'color');
    }
    texture.needsUpdate = true;
    sandColorTexture.needsUpdate = true;
  }, [surface]);

  const initializeSandColor = useCallback((image) => {
    if (!image) return;
    const colorCanvas = surface.sandColorTexture.image;
    const colorContext = colorCanvas.getContext('2d');
    colorContext.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    colorContext.drawImage(image, 0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
    const colorBase = document.createElement('canvas');
    colorBase.width = TEXTURE_WIDTH;
    colorBase.height = TEXTURE_HEIGHT;
    colorBase.getContext('2d').drawImage(colorCanvas, 0, 0);
    baseSandColorRef.current = colorBase;
    surface.sandColorTexture.needsUpdate = true;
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
      const colorBase = document.createElement('canvas');
      colorBase.width = TEXTURE_WIDTH;
      colorBase.height = TEXTURE_HEIGHT;
      colorBase.getContext('2d').drawImage(surface.sandColorTexture.image, 0, 0);
      baseSandColorRef.current = colorBase;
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
        const colorCanvas = surface.sandColorTexture.image;
        const colorContext = colorCanvas.getContext('2d');
        colorContext.clearRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
        if (baseSandColorRef.current) colorContext.drawImage(baseSandColorRef.current, 0, 0);
        const base = document.createElement('canvas');
        base.width = TEXTURE_WIDTH;
        base.height = TEXTURE_HEIGHT;
        base.getContext('2d').drawImage(surface.canvas, 0, 0);
        baseSandRef.current = base;
        const colorBase = document.createElement('canvas');
        colorBase.width = TEXTURE_WIDTH;
        colorBase.height = TEXTURE_HEIGHT;
        colorBase.getContext('2d').drawImage(colorCanvas, 0, 0);
        baseSandColorRef.current = colorBase;
        surface.texture.needsUpdate = true;
        surface.sandColorTexture.needsUpdate = true;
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
          initializeSandColor={initializeSandColor}
          lightingPreset={lightingPreset}
          lanternIntensity={lanternIntensity}
        />
      </Canvas>
    </div>
  );
}
