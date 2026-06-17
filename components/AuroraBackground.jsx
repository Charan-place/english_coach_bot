"use client";

// A fixed, full-viewport, decorative Three.js backdrop: a small drifting
// solar system (a few lit planets, one with a ring), a twinkling starfield,
// and a handful of comets/meteors wandering across the scene at random.
// Click anywhere on the page and a couple of extra comets streak through
// the exact point you clicked — pure atmosphere, zero interference with the
// UI (pointer-events stays off on the canvas; the click listener just rides
// the normal event bubble up to `window`).
//
// Mounted on the auth pages and the main chat page; each mount gets its own
// scene/renderer and tears everything down on unmount.

import { useEffect, useRef } from "react";
import * as THREE from "three";

const PLANETS = [
  { color: 0x8b5cf6, radius: 0.85, pos: [-3.4, 1.3, -5], spin: 0.12, orbit: 0.4, ring: false },
  { color: 0x14b8a6, radius: 0.55, pos: [3.6, -1.4, -6], spin: 0.2, orbit: 0.55, ring: false },
  { color: 0xec4899, radius: 1.15, pos: [1.2, 2.1, -8], spin: 0.08, orbit: 0.3, ring: true },
  { color: 0x3b82f6, radius: 0.4, pos: [-2.2, -2.2, -4], spin: 0.3, orbit: 0.6, ring: false },
];

const COMET_COLORS = [0xffffff, 0x7dd3fc, 0xc4b5fd, 0xf9a8d4, 0xfde68a];
const AMBIENT_COMET_COUNT = 9;
const TRAIL_LENGTH = 16;
const CLICK_PLANE_Z = -2.2;

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Builds one comet: a glowing head (small additive sphere) + a fading
 * vertex-colored trail (bright -> black, which disappears against the dark
 * backdrop thanks to additive blending — cheap, shader-free fake glow). */
function makeComet(scene, { color = pick(COMET_COLORS), headSize = 0.05 } = {}) {
  const positions = new Float32Array(TRAIL_LENGTH * 3);
  const colors = new Float32Array(TRAIL_LENGTH * 3);
  const c = new THREE.Color(color);
  for (let i = 0; i < TRAIL_LENGTH; i++) {
    const f = 1 - i / (TRAIL_LENGTH - 1);
    colors[i * 3] = c.r * f;
    colors[i * 3 + 1] = c.g * f;
    colors[i * 3 + 2] = c.b * f;
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const trailMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const trail = new THREE.Line(trailGeo, trailMat);
  scene.add(trail);

  const headGeo = new THREE.SphereGeometry(headSize, 8, 8);
  const headMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const head = new THREE.Mesh(headGeo, headMat);
  scene.add(head);

  return { trail, trailGeo, head, headGeo, headMat, trailMat, positions };
}

function disposeComet(scene, comet) {
  scene.remove(comet.trail);
  scene.remove(comet.head);
  comet.trailGeo.dispose();
  comet.trailMat.dispose();
  comet.headGeo.dispose();
  comet.headMat.dispose();
}

/** Random spawn just outside the visible frustum, heading roughly across it. */
function randomAmbientSpawn() {
  const side = Math.floor(Math.random() * 4); // 0 top,1 right,2 bottom,3 left
  const span = 7;
  let start, dir;
  if (side === 0) {
    start = new THREE.Vector3((Math.random() - 0.5) * span * 2, span * 0.7, -3 - Math.random() * 4);
    dir = new THREE.Vector3((Math.random() - 0.5) * 0.6, -1, 0);
  } else if (side === 2) {
    start = new THREE.Vector3((Math.random() - 0.5) * span * 2, -span * 0.7, -3 - Math.random() * 4);
    dir = new THREE.Vector3((Math.random() - 0.5) * 0.6, 1, 0);
  } else if (side === 1) {
    start = new THREE.Vector3(span, (Math.random() - 0.5) * span, -3 - Math.random() * 4);
    dir = new THREE.Vector3(-1, (Math.random() - 0.5) * 0.6, 0);
  } else {
    start = new THREE.Vector3(-span, (Math.random() - 0.5) * span, -3 - Math.random() * 4);
    dir = new THREE.Vector3(1, (Math.random() - 0.5) * 0.6, 0);
  }
  dir.normalize();
  const speed = 1.6 + Math.random() * 1.8;
  return { start, velocity: dir.multiplyScalar(speed) };
}

export default function AuroraBackground() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = window.innerWidth;
    let height = window.innerHeight;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 100);
    camera.position.z = 6;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // --- Lighting (so the planets read as lit 3D spheres, not flat discs) --
    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const keyLight = new THREE.PointLight(0xffffff, 2.2, 60);
    keyLight.position.set(4, 4, 8);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x8b5cf6, 1.1, 60);
    rimLight.position.set(-6, -3, 4);
    scene.add(rimLight);

    // --- Planets -----------------------------------------------------------
    const planets = PLANETS.map((cfg) => {
      const geometry = new THREE.SphereGeometry(cfg.radius, 28, 28);
      const material = new THREE.MeshStandardMaterial({
        color: cfg.color,
        roughness: 0.55,
        metalness: 0.25,
        emissive: cfg.color,
        emissiveIntensity: 0.12,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...cfg.pos);
      scene.add(mesh);

      let ring = null;
      let ringGeo = null;
      let ringMat = null;
      if (cfg.ring) {
        ringGeo = new THREE.RingGeometry(cfg.radius * 1.5, cfg.radius * 2.1, 48);
        ringMat = new THREE.MeshBasicMaterial({
          color: cfg.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.32,
        });
        ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.copy(mesh.position);
        ring.rotation.x = Math.PI / 2.4;
        ring.rotation.z = 0.4;
        scene.add(ring);
      }

      return { mesh, geometry, material, ring, ringGeo, ringMat, cfg, basePos: [...cfg.pos], seed: Math.random() * Math.PI * 2 };
    });

    // --- Starfield -----------------------------------------------------------
    const STAR_COUNT = 260;
    const starPositions = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 20;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 14;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 12 - 3;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.028,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeometry, starMaterial);
    scene.add(stars);

    // --- Comets / meteors ------------------------------------------------
    // Ambient ones wander randomly forever (respawned once they exit frame);
    // "click" ones are spawned on demand and fly straight through the point
    // the user clicked, then get cleaned up.
    const comets = [];

    function spawnAmbientComet() {
      const { start, velocity } = randomAmbientSpawn();
      const comet = makeComet(scene);
      comet.position = start.clone();
      comet.velocity = velocity;
      comet.kind = "ambient";
      for (let i = 0; i < TRAIL_LENGTH; i++) {
        comet.positions[i * 3] = start.x;
        comet.positions[i * 3 + 1] = start.y;
        comet.positions[i * 3 + 2] = start.z;
      }
      comet.head.position.copy(start);
      comets.push(comet);
    }

    function spawnClickComet(targetPoint, index) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 9 + Math.random() * 2;
      const start = new THREE.Vector3(
        targetPoint.x + Math.cos(angle) * radius,
        targetPoint.y + Math.sin(angle) * radius,
        targetPoint.z + (Math.random() - 0.5) * 1.5
      );
      const velocity = targetPoint.clone().sub(start).normalize().multiplyScalar(5.5 + Math.random() * 1.5);
      const comet = makeComet(scene, { color: index === 0 ? 0xfde68a : 0xffffff, headSize: 0.075 });
      comet.position = start.clone();
      comet.velocity = velocity;
      comet.kind = "click";
      for (let i = 0; i < TRAIL_LENGTH; i++) {
        comet.positions[i * 3] = start.x;
        comet.positions[i * 3 + 1] = start.y;
        comet.positions[i * 3 + 2] = start.z;
      }
      comet.head.position.copy(start);
      comets.push(comet);
    }

    for (let i = 0; i < AMBIENT_COMET_COUNT; i++) {
      spawnAmbientComet();
      // Stagger initial positions along their own path so they don't all
      // appear in a single-file line on first paint.
      const c = comets[comets.length - 1];
      const travel = Math.random() * 6;
      c.position.add(c.velocity.clone().multiplyScalar(travel));
    }

    const FRAME_BOUNDS = { x: 11, y: 7.5, zMin: -10, zMax: 3 };
    function isOutOfBounds(p) {
      return Math.abs(p.x) > FRAME_BOUNDS.x || Math.abs(p.y) > FRAME_BOUNDS.y || p.z < FRAME_BOUNDS.zMin || p.z > FRAME_BOUNDS.zMax;
    }

    // --- Click handler: ride the natural event bubble, never intercept it --
    const raycaster = new THREE.Raycaster();
    const clickPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CLICK_PLANE_Z);

    function handleClick(e) {
      const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const target = new THREE.Vector3();
      const hit = raycaster.ray.intersectPlane(clickPlane, target);
      if (!hit) return;
      spawnClickComet(target, 0);
      spawnClickComet(target, 1);
    }
    window.addEventListener("click", handleClick);

    let rafId = null;
    const clock = new THREE.Clock();

    function animate() {
      const t = clock.getElapsedTime();
      const dt = Math.min(clock.getDelta(), 0.05);

      planets.forEach(({ mesh, ring, cfg, basePos, seed }) => {
        mesh.rotation.y += cfg.spin * 0.01;
        mesh.position.x = basePos[0] + Math.sin(t * 0.07 + seed) * cfg.orbit;
        mesh.position.y = basePos[1] + Math.cos(t * 0.05 + seed) * cfg.orbit * 0.6;
        if (ring) {
          ring.position.copy(mesh.position);
          ring.rotation.z += 0.0006;
        }
      });

      stars.rotation.y = t * 0.008;

      for (let ci = comets.length - 1; ci >= 0; ci--) {
        const comet = comets[ci];
        comet.position.add(comet.velocity.clone().multiplyScalar(dt));

        // Shift trail ring-buffer back, write new head position at index 0.
        for (let i = TRAIL_LENGTH - 1; i > 0; i--) {
          comet.positions[i * 3] = comet.positions[(i - 1) * 3];
          comet.positions[i * 3 + 1] = comet.positions[(i - 1) * 3 + 1];
          comet.positions[i * 3 + 2] = comet.positions[(i - 1) * 3 + 2];
        }
        comet.positions[0] = comet.position.x;
        comet.positions[1] = comet.position.y;
        comet.positions[2] = comet.position.z;
        comet.trailGeo.attributes.position.needsUpdate = true;
        comet.head.position.copy(comet.position);

        if (isOutOfBounds(comet.position)) {
          disposeComet(scene, comet);
          comets.splice(ci, 1);
          if (comet.kind === "ambient") spawnAmbientComet();
        }
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    }
    animate();

    function handleResize() {
      width = window.innerWidth;
      height = window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    }
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("click", handleClick);
      if (rafId != null) cancelAnimationFrame(rafId);

      planets.forEach(({ geometry, material, ringGeo, ringMat }) => {
        geometry.dispose();
        material.dispose();
        ringGeo?.dispose();
        ringMat?.dispose();
      });
      starGeometry.dispose();
      starMaterial.dispose();
      comets.forEach((c) => disposeComet(scene, c));
      renderer.dispose();

      if (renderer.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div className="aurora-bg" ref={containerRef} aria-hidden="true" />;
}
