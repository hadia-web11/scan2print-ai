"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export default function StlViewer({ stlUrl }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // 1. Create scene and set Z as the up axis (matches 3D printer coordinates)
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f172a);

    const width = container.clientWidth;
    const height = container.clientHeight;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.up.set(0, 0, 1); // Z up
    camera.position.set(60, -60, 50);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // 2. Add orbit controls so the user can rotate/zoom the model
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    // 3. Add lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
    dirLight.position.set(100, -100, 150);
    scene.add(dirLight);

    // 4. Add a 220x220 mm print bed grid on the XY plane (Z = 0)
    const grid = new THREE.GridHelper(220, 22, 0x475569, 0x1e293b);
    grid.rotation.x = Math.PI / 2; // Rotate grid from XZ plane to XY plane
    scene.add(grid);

    // 5. Load the STL file if provided
    if (stlUrl) {
      const loader = new STLLoader();
      loader.load(stlUrl, (geometry) => {
        const material = new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          roughness: 0.4,
          metalness: 0.1,
        });
        const mesh = new THREE.Mesh(geometry, material);
        scene.add(mesh);

        // Center camera on the loaded model
        const box = new THREE.Box3().setFromObject(mesh);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 20);

        controls.target.copy(center);
        camera.position.set(
          center.x + maxDim * 1.8,
          center.y - maxDim * 1.8,
          center.z + maxDim * 1.4
        );
        controls.update();
      });
    }

    // 6. Animation loop
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // 7. Handle window resize
    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
    };
  }, [stlUrl]);

  return <div ref={containerRef} className="viewer" />;
}
