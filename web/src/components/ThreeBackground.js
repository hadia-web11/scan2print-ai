"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

// Animated dark 3D wireframe + particle background using Three.js
export default function ThreeBackground() {
  const mountRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    camera.position.z = 32;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // 1. Floating wireframe torus knot (represents 3D printing geometry)
    const knotGeo = new THREE.TorusKnotGeometry(9, 2.4, 96, 16);
    const knotMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.14,
    });
    const knot = new THREE.Mesh(knotGeo, knotMat);
    knot.position.set(14, 2, -10);
    scene.add(knot);

    // 2. Floating wireframe icosahedron on the left
    const icoGeo = new THREE.IcosahedronGeometry(7, 1);
    const icoMat = new THREE.MeshBasicMaterial({
      color: 0x818cf8,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
    });
    const ico = new THREE.Mesh(icoGeo, icoMat);
    ico.position.set(-16, -4, -8);
    scene.add(ico);

    // 3. Subtle 3D print-bed grid floating below
    const grid = new THREE.GridHelper(120, 30, 0x1e3a8a, 0x0f172a);
    grid.position.y = -18;
    scene.add(grid);

    // 4. Floating star / filament-dust particles
    const count = 220;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) {
      positions[i] = (Math.random() - 0.5) * 90;
    }
    const partGeo = new THREE.BufferGeometry();
    partGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const partMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.28,
      transparent: true,
      opacity: 0.55,
    });
    const particles = new THREE.Points(partGeo, partMat);
    scene.add(particles);

    // Gentle mouse parallax
    let mouseX = 0;
    let mouseY = 0;
    const onMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 4;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 4;
    };
    window.addEventListener("mousemove", onMouseMove);

    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      knot.rotation.x += 0.0025;
      knot.rotation.y += 0.0035;
      ico.rotation.x -= 0.002;
      ico.rotation.y += 0.003;
      particles.rotation.y += 0.0008;

      camera.position.x += (mouseX - camera.position.x) * 0.03;
      camera.position.y += (-mouseY - camera.position.y) * 0.03;
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, []);

  return <div ref={mountRef} className="three-bg" aria-hidden="true" />;
}
