// Reflection cards for the Jobs 2027 person and their machine transformation.
// Baked once into PMREM; the cards never appear in the transparent scene.
import { Scene, Mesh, SphereGeometry, PlaneGeometry, MeshBasicMaterial, BackSide } from 'three';

export function createMascotStudio() {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(12, 16, 12), new MeshBasicMaterial({ color: '#34313D', side: BackSide })));
  const card = (color, intensity, width, height, position) => {
    const material = new MeshBasicMaterial({ color });
    material.color.multiplyScalar(intensity);
    const mesh = new Mesh(new PlaneGeometry(width, height), material);
    mesh.position.set(...position);
    mesh.lookAt(0, 1, 0);
    scene.add(mesh);
  };
  card('#FFF1DF', 5, 3, 4, [-3, 4, 4]);
  card('#DFEAFF', 2.2, 2, 3.5, [4, 2, 3]);
  card('#FFFFFF', 3, 3, 2, [0, 6, 0]);
  card('#CBB8F2', 2.5, 1.2, 3.5, [2, 3, -4]);
  return {
    scene,
    dispose() {
      scene.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        object.material.dispose();
      });
    },
  };
}
