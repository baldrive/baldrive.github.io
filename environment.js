
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

export async function createEnvironment(scene) {

  // Lausanne map origin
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

  // Road widths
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

  const sidewalkRoads = [
    'primary',
    'secondary',
    'tertiary',
    'residential',
    'unclassified',
    'living_street',
    'service'
  ];

  // Geometry buffers
  const roadVertices = [];
  const roadIndices = [];

  const sidewalkVertices = [];
  const sidewalkIndices = [];

  const curbVertices = [];
  const curbIndices = [];

  // Add road surface
  function addRoad(points, width) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = convertCoordinates(points[i][0], points[i][1]);
      const b = convertCoordinates(points[i + 1][0], points[i + 1][1]);

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);

      if (length < 0.1) continue;

      const sideX = -dz / length * width / 2;
      const sideZ = dx / length * width / 2;

      const start = roadVertices.length / 3;

      roadVertices.push(
        a.x + sideX, 0.02, a.z + sideZ,
        a.x - sideX, 0.02, a.z - sideZ,
        b.x + sideX, 0.02, b.z + sideZ,
        b.x - sideX, 0.02, b.z - sideZ
      );

      roadIndices.push(
        start, start + 1, start + 2,
        start + 1, start + 3, start + 2
      );
    }
  }

  // Calculate smooth offset points for sidewalks
  function makeOffsetPath(points, offset, side) {
    const result = [];

    for (let i = 0; i < points.length; i++) {
      let nx = 0;
      let nz = 0;

      if (i === 0 || i === points.length - 1) {
        const a = points[i === 0 ? 0 : i - 1];
        const b = points[i === 0 ? 1 : i];

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length = Math.hypot(dx, dz) || 1;

        nx = -dz / length;
        nz = dx / length;
      } else {
        const previous = points[i - 1];
        const current = points[i];
        const next = points[i + 1];

        const dx1 = current.x - previous.x;
        const dz1 = current.z - previous.z;
        const len1 = Math.hypot(dx1, dz1) || 1;

        const dx2 = next.x - current.x;
        const dz2 = next.z - current.z;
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

        const denominator = nx * n2x + nz * n2z;
        const safeDenominator =
          Math.abs(denominator) < 0.25 ? 0.25 : denominator;

        const miter = Math.min(
          Math.abs(offset / safeDenominator),
          offset * 2.5
        );

        result.push({
          x: current.x + nx * miter * side,
          z: current.z + nz * miter * side
        });

        continue;
      }

      result.push({
        x: points[i].x + nx * offset * side,
        z: points[i].z + nz * offset * side
      });
    }

    return result;
  }

  // Create a pavement on both sides of a road
  function addSidewalks(coordinates, roadWidth) {
    const points = coordinates
      .map(point => convertCoordinates(point[0], point[1]));

    if (points.length < 2) return;

    const sidewalkWidth = 1.6;
    const curbWidth = 0.14;
    const roadEdge = roadWidth / 2;

    for (const side of [-1, 1]) {

      const curbInner = makeOffsetPath(
        points, roadEdge, side
      );

      const curbOuter = makeOffsetPath(
        points, roadEdge + curbWidth, side
      );

      const pavementOuter = makeOffsetPath(
        points, roadEdge + curbWidth + sidewalkWidth, side
      );

      // Pavement surface
      for (let i = 0; i < points.length - 1; i++) {
        const start = sidewalkVertices.length / 3;

        sidewalkVertices.push(
          curbOuter[i].x, 0.055, curbOuter[i].z,
          pavementOuter[i].x, 0.055, pavementOuter[i].z,
          curbOuter[i + 1].x, 0.055, curbOuter[i + 1].z,
          pavementOuter[i + 1].x, 0.055, pavementOuter[i + 1].z
        );

        sidewalkIndices.push(
          start, start + 1, start + 2,
          start + 1, start + 3, start + 2
        );

        // Raised kerb top
        const curbStart = curbVertices.length / 3;

        curbVertices.push(
          curbInner[i].x, 0.14, curbInner[i].z,
          curbOuter[i].x, 0.14, curbOuter[i].z,
          curbInner[i + 1].x, 0.14, curbInner[i + 1].z,
          curbOuter[i + 1].x, 0.14, curbOuter[i + 1].z
        );

        curbIndices.push(
          curbStart, curbStart + 1, curbStart + 2,
          curbStart + 1, curbStart + 3, curbStart + 2
        );
      }
    }
  }

  // Load roads
  console.log('Loading Lausanne roads...');

  try {
    const response = await fetch('./maps/lausanne-roads.geojson');

    if (!response.ok) {
      throw new Error('Could not load roads: ' + response.status);
    }

    const data = await response.json();

    for (const feature of data.features || []) {
      const properties = feature.properties || {};
      const highway = properties.highway || properties.tags?.highway;
      const geometry = feature.geometry;

      if (!geometry || !highway) continue;

      const width = roadWidths[highway] || 5;

      // Respect explicit sidewalk=no tags
      const sidewalkTag =
        properties.sidewalk || properties.tags?.sidewalk;

      const hasSidewalks =
        sidewalkRoads.includes(highway) &&
        sidewalkTag !== 'no' &&
        sidewalkTag !== 'none';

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
    }

    function makeMesh(vertices, indices, color, yPosition) {
      if (vertices.length === 0) return null;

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
      scene.add(mesh);

      return mesh;
    }

    makeMesh(roadVertices, roadIndices, 0x35383d, 0);
    makeMesh(sidewalkVertices, sidewalkIndices, 0xb9b8b2, 0);
    makeMesh(curbVertices, curbIndices, 0x858585, 0);

    console.log('Lausanne roads loaded:', data.features.length);
    console.log('Sidewalk sections created:', sidewalkIndices.length / 6);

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

        if (index === 0) {
          shape.moveTo(position.x, -position.z);
        } else {
          shape.lineTo(position.x, -position.z);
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

    console.log('THIS IS THE NEW ENVIRONMENT.JS')

  } catch (error) {
    console.error('Building loading failed:', error);
  }
}
