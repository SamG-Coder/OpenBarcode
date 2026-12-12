import {
  WebGLRenderer,
  Scene,
  PerspectiveCamera,
  Mesh,
  MeshStandardMaterial,
  HemisphereLight,
  DirectionalLight,
  SRGBColorSpace,
  Float32BufferAttribute,
} from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

// Render the exported triangles. Repaint only on changes, including drag and zoom.
let view;
export function show(canvas, bytes) {
  if (!view) {
    const renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      canvas,
    });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const camera = new PerspectiveCamera(32, 1, 0.1, 2000);
    camera.up.set(0, 0, 1);
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x9296c8, 1.8));
    const light = new DirectionalLight(0xfffdf8, 2.2);
    light.position.set(-5, -3, 9);
    scene.add(light);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    const paint = () => renderer.render(scene, camera);
    controls.addEventListener("change", paint);
    const resize = () => {
      if (canvas.clientWidth < 1 || canvas.clientHeight < 1) return;
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
      camera.aspect = canvas.clientWidth / canvas.clientHeight;
      camera.updateProjectionMatrix();
      paint();
    };
    new ResizeObserver(resize).observe(canvas);
    view = {
      scene,
      controls,
      camera,
      resize,
      material: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.6,
      }),
    };
  }
  const { scene, controls, camera, material, resize } = view;
  const geometry = new STLLoader().parse(bytes.buffer);
  if (view.model) {
    scene.remove(view.model);
    view.model.geometry.dispose();
  }
  const points = geometry.attributes.position;
  const colors = new Float32Array(points.count * 3);
  for (let i = 0; i < points.count; i++) {
    const v = points.getZ(i) > 2 ? 0.018 : 0.82;
    colors.set([v, v, v + 0.02], i * 3);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.center();
  geometry.computeBoundingSphere();
  const r = geometry.boundingSphere.radius;
  view.model = new Mesh(geometry, material);
  scene.add(view.model);
  camera.position.set(0.74 * r, -1.94 * r, 2.88 * r);
  controls.minDistance = 0.6 * r;
  controls.maxDistance = 7 * r;
  controls.update();
  resize();
  const { max, min } = geometry.boundingBox;
  const mm = (v) => +v.toFixed(2);
  return mm(max.x - min.x) + " × " + mm(max.y - min.y) + " mm";
}
