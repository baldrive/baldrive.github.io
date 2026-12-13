
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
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
    await loadBuildings(scene);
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

  // Load Lausanne road data
  console.log('Loading Lausanne roads...');

  try {
    const response = await fetch('./maps/lausanne-roads.geojson');

    if (!response.ok) {
      throw new Error('Could not load Lausanne GeoJSON');
    }

    const data = await response.json();

    const vertices = [];
    const indices = [];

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

    // Process roads
    for (const feature of data.features) {

      const properties = feature.properties || {};
      const highway =
        properties.highway ||
        properties.tags?.highway;

      const width = roadWidths[highway] || 5;

      const geometry = feature.geometry;

      if (!geometry) continue;

      if (geometry.type === 'LineString') {
        addRoad(geometry.coordinates, width);
      }

      if (geometry.type === 'MultiLineString') {
        for (const line of geometry.coordinates) {
          addRoad(line, width);
        }
      }
    }

    // Create one combined road mesh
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

    console.log('Lausanne roads loaded:', data.features.length);

  } 

    async function loadBuildings(scene) {
  console.log("Loading Lausanne buildings...");

  const response = await fetch('./maps/lausanne-buildings.geojson');
  const geojson = await response.json();
  console.log("Building GeoJSON:", geojson);
  console.log("Number of features:", geojson.features?.length);
  console.log("First building:", geojson.features?.[0]);

  const buildings = new THREE.Group();

  const originLat = 46.53;
  const originLon = 6.63;
  const scale = 111320;
  const lonScale = Math.cos(originLat * Math.PI / 180);

  geojson.features.forEach(feature => {
    const coordinates = feature.geometry.coordinates;

    if (!coordinates || !coordinates.length) return;

    const polygon = coordinates[0];

    const shape = new THREE.Shape();

    polygon.forEach((point, index) => {
      const x = (point[0] - originLon) * scale * lonScale;
      const z = -(point[1] - originLat) * scale;

      if (index === 0) shape.moveTo(x, z);
      else shape.lineTo(x, z);
    });

    const height = Number(feature.properties?.['height']) ||
                   Number(feature.properties?.['building:levels']) * 3 ||
                   9;

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: height,
      bevelEnabled: false
    });

    const material = new THREE.MeshStandardMaterial({
      color: 0xb7b7b7,
      roughness: 0.9
    });

    const building = new THREE.Mesh(geometry, material);
    building.rotation.x = -Math.PI / 2;
    building.position.y = 0;

    buildings.add(building);
  });

  scene.add(buildings);

  console.log("Lausanne buildings loaded:", buildings.children.length);
}
  
  catch (error) {
    console.error('Map loading failed:', error);
    alert('Could not load Lausanne map. Check the maps folder.');
  }
}
