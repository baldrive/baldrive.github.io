
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

export async function createEnvironment(scene) {

  // Lausanne map origin
  const originLat = 46.53;
  const originLon = 6.63;

  const metersPerDegree = 111320;
  const longitudeScale = Math.cos(originLat * Math.PI / 180);

  // Convert geographic coordinates into game coordinates
  function convertCoordinates(lon, lat) {
    return {
      x: (lon - originLon) * metersPerDegree * longitudeScale,
      z: -(lat - originLat) * metersPerDegree
    };
  }

  // Ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(10000, 10000),
    new THREE.MeshStandardMaterial({ color: 0x66785b })
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);

  // Lighting
  const sunlight = new THREE.DirectionalLight(0xffffff, 2);
  sunlight.position.set(100, 200, 100);
  scene.add(sunlight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));

  // Road widths in metres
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

  // Load roads
  console.log('Loading Lausanne roads...');

  try {
    const response = await fetch('./maps/lausanne-roads.geojson');

    if (!response.ok) {
      throw new Error('Could not load Lausanne roads: ' + response.status);
    }

    const data = await response.json();

    const vertices = [];
    const indices = [];

    const sidewalkVertices = [];
const sidewalkIndices = [];

function addSidewalks(points, roadWidth) {
  const sidewalkWidth = 1.8;
  const offset = roadWidth / 2 + sidewalkWidth / 2;

  for (let i = 0; i < points.length - 1; i++) {
    const a = convertCoordinates(points[i][0], points[i][1]);
    const b = convertCoordinates(points[i + 1][0], points[i + 1][1]);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);

    if (length < 0.1) continue;

    const nx = -dz / length;
    const nz = dx / length;

    for (const side of [-1, 1]) {
      const innerA = {
        x: a.x + nx * offset * side,
        z: a.z + nz * offset * side
      };

      const outerA = {
        x: a.x + nx * (offset + sidewalkWidth) * side,
        z: a.z + nz * (offset + sidewalkWidth) * side
      };

      const innerB = {
        x: b.x + nx * offset * side,
        z: b.z + nz * offset * side
      };

      const outerB = {
        x: b.x + nx * (offset + sidewalkWidth) * side,
        z: b.z + nz * (offset + sidewalkWidth) * side
      };

      const start = sidewalkVertices.length / 3;

      sidewalkVertices.push(
        innerA.x, 0.04, innerA.z,
        outerA.x, 0.04, outerA.z,
        innerB.x, 0.04, innerB.z,
        outerB.x, 0.04, outerB.z
      );

      sidewalkIndices.push(
        start, start + 1, start + 2,
        start + 1, start + 3, start + 2
      );
    }
  }
}

    function addRoad(points, width) {
      for (let i = 0; i < points.length - 1; i++) {
        const a = convertCoordinates(points[i][0], points[i][1]);
        const b = convertCoordinates(points[i + 1][0], points[i + 1][1]);

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.sqrt(dx * dx + dz * dz);

        if (length < 0.01) continue;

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

    for (const feature of data.features) {
      const properties = feature.properties || {};
      const highway = properties.highway || properties.tags?.highway;
      const width = roadWidths[highway] || 5;
      const geometry = feature.geometry;

      if (!geometry) continue;

     const hasSidewalks = [
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'unclassified',
  'living_street',
  'service'
].includes(highway);

if (geometry.type === 'LineString') {
  addRoad(geometry.coordinates, width);

  if (hasSidewalks) {
    addSidewalks(geometry.coordinates, width);
  }
}

if (geometry.type === 'MultiLineString') {
  for (const line of geometry.coordinates) {
    addRoad(line, width);

    if (hasSidewalks) {
      addSidewalks(line, width);
    }
  }
}

      if (geometry.type === 'MultiLineString') {
        for (const line of geometry.coordinates) {
          addRoad(line, width);
        }
      }
    }

    const roadGeometry = new THREE.BufferGeometry();

    roadGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(vertices, 3)
    );

    roadGeometry.setIndex(indices);
    roadGeometry.computeVertexNormals();

    const roads = new THREE.Mesh(
      roadGeometry,
      new THREE.MeshStandardMaterial({
        color: 0x35383d,
        side: THREE.DoubleSide
      })
    );

    scene.add(roads);

    // Create sidewalks
const sidewalkGeometry = new THREE.BufferGeometry();

sidewalkGeometry.setAttribute(
  'position',
  new THREE.Float32BufferAttribute(sidewalkVertices, 3)
);

sidewalkGeometry.setIndex(sidewalkIndices);
sidewalkGeometry.computeVertexNormals();

const sidewalks = new THREE.Mesh(
  sidewalkGeometry,
  new THREE.MeshStandardMaterial({
    color: 0x999999,
    roughness: 1,
    side: THREE.DoubleSide
  })
);

scene.add(sidewalks);

console.log('Sidewalk sections created:', sidewalkIndices.length / 6);

    console.log('Lausanne roads loaded:', data.features.length);

  } catch (error) {
    console.error('Road loading failed:', error);
  }

  // Load buildings
  console.log('Loading Lausanne buildings...');

  try {
    const response = await fetch('./maps/lausanne-buildings.geojson');

    if (!response.ok) {
      throw new Error('Could not load buildings: ' + response.status);
    }

    const geojson = await response.json();
    const buildings = new THREE.Group();

    let buildingCount = 0;

    function addBuilding(ring, properties) {
      if (!ring || ring.length < 4) return;

      const shape = new THREE.Shape();

      ring.forEach((point, index) => {
        const position = convertCoordinates(point[0], point[1]);

        // Shape's local Y is inverted so extrusion points upwards
        const x = position.x;
        const y = -position.z;

        if (index === 0) {
          shape.moveTo(x, y);
        } else {
          shape.lineTo(x, y);
        }
      });

      const heightValue = parseFloat(
        properties.height || properties['building:height']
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

      const material = new THREE.MeshStandardMaterial({
        color: 0xb7b7b7,
        roughness: 0.9,
        side: THREE.DoubleSide
      });

      const building = new THREE.Mesh(geometry, material);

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
}
