
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

export async function createEnvironment(scene) {

  // =====================================
  // LAUSANNE MAP COORDINATES
  // =====================================

  const originLat = 46.53;
  const originLon = 6.63;
  const metersPerDegree = 111320;
  const longitudeScale = Math.cos(originLat * Math.PI / 180);

  function convertCoordinates(lon, lat) {
    return {
      x: (lon - originLon) * metersPerDegree * longitudeScale,
      z: -(lat - originLat) * metersPerDegree
    };
  }

  // =====================================
  // GROUND AND LIGHTING
  // =====================================

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(10000, 10000),
    new THREE.MeshStandardMaterial({
      color: 0x66785b,
      roughness: 1
    })
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);

  const sunlight = new THREE.DirectionalLight(0xffffff, 2);
  sunlight.position.set(100, 200, 100);
  scene.add(sunlight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));

  // =====================================
  // ROAD WIDTHS
  // =====================================

  const roadWidths = {
    motorway: 14,
    trunk: 12,
    primary: 10,
    secondary: 8,
    tertiary: 7,
    residential: 6,
    unclassified: 5,
    living_street: 4,
    service: 4,
    motorway_link: 7,
    trunk_link: 7,
    primary_link: 6,
    secondary_link: 6,
    tertiary_link: 5
  };

  // =====================================
  // SHARED MESH CREATOR
  // =====================================

  function createMesh(vertices, indices, color, yPosition = 0) {
    if (vertices.length === 0 || indices.length === 0) {
      return null;
    }

    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(vertices, 3)
    );

    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color,
        roughness: 1,
        side: THREE.DoubleSide
      })
    );

    mesh.position.y = yPosition;
    mesh.receiveShadow = true;
    scene.add(mesh);

    return mesh;
  }

  // =====================================
  // LOAD ROADS
  // =====================================

  console.log('Loading Lausanne roads...');

  try {
    const response = await fetch('./maps/lausanne-roads.geojson');

    if (!response.ok) {
      throw new Error('Road file error: ' + response.status);
    }

    const data = await response.json();

    const vertices = [];
    const indices = [];

    function addRoad(coordinates, width) {
      for (let i = 0; i < coordinates.length - 1; i++) {

        const a = convertCoordinates(
          coordinates[i][0],
          coordinates[i][1]
        );

        const b = convertCoordinates(
          coordinates[i + 1][0],
          coordinates[i + 1][1]
        );

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz);

        if (length < 0.1) continue;

        const sideX = -dz / length * width / 2;
        const sideZ = dx / length * width / 2;

        const start = vertices.length / 3;

        vertices.push(
          a.x + sideX, 0.02, a.z + sideZ,
          a.x - sideX, 0.02, a.z - sideZ,
          b.x + sideX, 0.02, b.z + sideZ,
          b.x - sideX, 0.02, b.z - sideZ
        );

        indices.push(
          start, start + 1, start + 2,
          start + 1, start + 3, start + 2
        );
      }
    }

    for (const feature of data.features || []) {
      const properties = feature.properties || {};
      const highway =
        properties.highway || properties.tags?.highway;

      const geometry = feature.geometry;

      if (!geometry || !highway) continue;

      const width = roadWidths[highway] || 5;

      if (geometry.type === 'LineString') {
        addRoad(geometry.coordinates, width);
      }

      if (geometry.type === 'MultiLineString') {
        for (const line of geometry.coordinates) {
          addRoad(line, width);
        }
      }
    }

    createMesh(vertices, indices, 0x35383d);

    console.log('Lausanne roads loaded:', data.features.length);

  } catch (error) {
    console.error('Road loading failed:', error);
  }

  // =====================================
  // LOAD REAL OPENSTREETMAP SIDEWALKS
  // =====================================

  console.log('Loading real Lausanne sidewalks...');

  try {
    const response = await fetch('./maps/lausanne-sidewalks.geojson');

    if (!response.ok) {
      throw new Error('Sidewalk file error: ' + response.status);
    }

    const data = await response.json();

    const vertices = [];
    const indices = [];

    // Width of the rendered sidewalk
    const sidewalkWidth = 1.8;

    function addSidewalk(coordinates) {
      if (!coordinates || coordinates.length < 2) return;

      const points = coordinates.map(point =>
        convertCoordinates(point[0], point[1])
      );

      // Calculate a joined pavement strip
      for (let i = 0; i < points.length; i++) {

        const previous = points[Math.max(0, i - 1)];
        const next = points[Math.min(points.length - 1, i + 1)];

        const dx = next.x - previous.x;
        const dz = next.z - previous.z;
        const length = Math.hypot(dx, dz);

        if (length < 0.1) continue;

        let nx = -dz / length;
        let nz = dx / length;

        // Improve the join at bends
        if (i > 0 && i < points.length - 1) {
          const before = points[i - 1];
          const current = points[i];
          const after = points[i + 1];

          const dx1 = current.x - before.x;
          const dz1 = current.z - before.z;
          const len1 = Math.hypot(dx1, dz1) || 1;

          const dx2 = after.x - current.x;
          const dz2 = after.z - current.z;
          const len2 = Math.hypot(dx2, dz2) || 1;

          const n1x = -dz1 / len1;
          const n1z = dx1 / len1;
          const n2x = -dz2 / len2;
          const n2z = dx2 / len2;

          nx = n1x + n2x;
          nz = n1z + n2z;

          const normalLength = Math.hypot(nx, nz) || 1;
          nx /= normalLength;
          nz /= normalLength;

          const dot = nx * n2x + nz * n2z;
          const miter = Math.min(
            (sidewalkWidth / 2) / Math.max(Math.abs(dot), 0.5),
            sidewalkWidth
          );

          nx *= miter / (sidewalkWidth / 2);
          nz *= miter / (sidewalkWidth / 2);
        }

        const point = points[i];
        const halfWidth = sidewalkWidth / 2;

        vertices.push(
          point.x + nx * halfWidth,
          0.065,
          point.z + nz * halfWidth,

          point.x - nx * halfWidth,
          0.065,
          point.z - nz * halfWidth
        );
      }

      const pointCount = vertices.length / 3;
      const start = pointCount - points.length * 2;

      for (let i = 0; i < points.length - 1; i++) {
        const a = start + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;

        indices.push(
          a, b, c,
          b, d, c
        );
      }
    }

    for (const feature of data.features || []) {
      const geometry = feature.geometry;

      if (!geometry) continue;

      if (geometry.type === 'LineString') {
        addSidewalk(geometry.coordinates);
      }

      if (geometry.type === 'MultiLineString') {
        for (const line of geometry.coordinates) {
          addSidewalk(line);
        }
      }
    }

    createMesh(vertices, indices, 0xbdbbb4);

    console.log(
      'Real Lausanne sidewalks loaded:',
      data.features.length
    );

    console.log(
      'Sidewalk sections created:',
      indices.length / 6
    );

  } catch (error) {
    console.error('Sidewalk loading failed:', error);
  }

  // =====================================
  // LOAD BUILDINGS
  // =====================================

  console.log('Loading Lausanne buildings...');

  try {
    const response = await fetch('./maps/lausanne-buildings.geojson');

    if (!response.ok) {
      throw new Error('Building file error: ' + response.status);
    }

    const geojson = await response.json();
    const buildings = new THREE.Group();

    let buildingCount = 0;

    function addBuilding(ring, properties) {
      if (!ring || ring.length < 4) return;

      const shape = new THREE.Shape();

      ring.forEach((point, index) => {
        const position = convertCoordinates(
          point[0],
          point[1]
        );

        if (index === 0) {
          shape.moveTo(position.x, -position.z);
        } else {
          shape.lineTo(position.x, -position.z);
        }
      });

      const heightValue = parseFloat(
        properties.height ||
        properties['building:height']
      );

      const levelsValue = parseFloat(
        properties['building:levels']
      );

      const height =
        Number.isFinite(heightValue) && heightValue > 0
          ? heightValue
          : Number.isFinite(levelsValue) && levelsValue > 0
            ? levelsValue * 3
            : 9;

      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false
      });

      const building = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({
          color: 0xb7b7b7,
          roughness: 0.9,
          side: THREE.DoubleSide
        })
      );

      building.rotation.x = -Math.PI / 2;
      building.position.y = 0;
      building.castShadow = true;
      building.receiveShadow = true;

      buildings.add(building);
      buildingCount++;
    }

    for (const feature of geojson.features || []) {
      if (!feature.geometry) continue;

      const properties = feature.properties || {};
      const geometry = feature.geometry;

      if (geometry.type === 'Polygon') {
        addBuilding(geometry.coordinates[0], properties);
      }

      if (geometry.type === 'MultiPolygon') {
        for (const polygon of geometry.coordinates) {
          addBuilding(polygon[0], properties);
        }
      }
    }

    scene.add(buildings);

    console.log('Lausanne buildings loaded:', buildingCount);

  } catch (error) {
    console.error('Building loading failed:', error);
  }

  console.log('New BALDRIVE environment loaded!');
}
