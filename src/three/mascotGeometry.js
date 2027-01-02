import { SphereGeometry, LatheGeometry, Vector2, Vector3, CatmullRomCurve3, TubeGeometry, BufferGeometry, Float32BufferAttribute, ShapeUtils } from 'three';

// Rounded, deliberately stylized facial planes, rather than an enlarged ball.
export function headGeometry(radius, detail) {
  const geometry = new SphereGeometry(radius, detail * 3, detail * 2);
  const p = geometry.attributes.position;
  const gaussian = (x, centre, width) => Math.exp(-Math.pow((x - centre) / width, 2));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const height = y / radius;
    x *= 0.96 * (1 - 0.23 * Math.max(0, -height) ** 2);
    y *= 1.1;
    if (z > 0) {
      const front = Math.min(1, z / (radius * 0.5));
      z *= 0.94;
      const cheeks = gaussian(Math.abs(x), 0.06, 0.03) * gaussian(y, -0.018, 0.035);
      const sockets = gaussian(Math.abs(x), 0.047, 0.023) * gaussian(y, 0.025, 0.02);
      const chin = gaussian(x, 0, 0.05) * gaussian(y, -0.085, 0.025);
      z += (cheeks * 0.012 - sockets * 0.006 + chin * 0.012) * front;
    } else z *= 1.03;
    p.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Elliptical swept locks give hair a readable silhouette and broad highlights.
export function hairLockGeometry(points, width, depth, segments = 16) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
  const geometry = new TubeGeometry(curve, segments, 1, 8, false);
  const frames = curve.computeFrenetFrames(segments, false);
  const p = geometry.attributes.position;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const centre = curve.getPointAt(t);
    const taper = Math.max(0.025, Math.sin(Math.PI * (0.18 + t * 0.82)) ** 0.7);
    for (let j = 0; j <= 8; j++) {
      const a = j / 8 * Math.PI * 2;
      const point = centre.clone()
        .addScaledVector(frames.normals[i], -Math.cos(a) * width * taper)
        .addScaledVector(frames.binormals[i], Math.sin(a) * depth * taper);
      p.setXYZ(i * 9 + j, point.x, point.y, point.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Continuous rounded limbs with a small fabric break at the elbow/knee.
export function limbGeometry(top, bottom, length, detail, cloth = false) {
  const profile = [
    [0.001, -length], [bottom * 0.8, -length + 0.003], [bottom, -length + 0.014],
    [bottom * 1.03, -length * 0.83], [bottom * 1.12, -length * 0.6],
    [top * 1.02, -length * 0.28], [top, -length * 0.09], [top * 0.8, 0], [0.001, top * 0.3],
  ].map(p => new Vector2(...p));
  const geometry = new LatheGeometry(profile, detail);
  if (cloth) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), theta = Math.atan2(p.getX(i), p.getZ(i));
      const fold = Math.exp(-Math.pow((y + length * 0.82) / (length * 0.08), 2));
      const k = 1 + Math.sin(theta * 3 + 0.6) * fold * 0.035;
      p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

// A shaped lapel or collar with individually placed depths, following the chest.
export function garmentPanelGeometry(points) {
  const contour = points.map(([x, y]) => new Vector2(x, y));
  const triangles = ShapeUtils.triangulateShape(contour, []);
  const positions = [];
  for (const triangle of triangles) for (const index of triangle) positions.push(...points[index]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(positions.flatMap((_, i) => i % 3 === 0 ? [positions[i] * 3, positions[i + 1] * 3] : []), 2));
  geometry.computeVertexNormals();
  return geometry;
}
