
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { CollalaLoader } from
  'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/CollaaLoader.js';
import { createEnvironment } from './environment.js';

// =====================================
// GARAGE PREVIEW
// =====================================

function createGaragePreview() {
  const container = document.getElementById('garage-preview');

  if (!container) {
    console.error('garage-preview element not found!');
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x18283b);

  const camera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / container.clientHeight,
    0.1,
    100
  );

  camera.position.set(5, 3, 6);
  camera.lookAt(0, 1, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 1.5));

  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(5, 8, 5);
  scene.add(light);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshStandardMaterial({ color: 0x303b49 })
  );

  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  scene.add(floor);

  const car = createCar();
  scene.add(car);

  function animatePreview() {
    requestAnimationFrame(animatePreview);
    car.rotation.y += 0.005;
    renderer.render(scene, camera);
  }

  animatePreview();
}

// =====================================
// CAR MODEL
// =====================================

function createCar() {
  const car = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(2, 0.8, 4),
    new THREE.MeshStandardMaterial({
      color: 0x164b83,
      metalness: 0.5,
      roughness: 0.3
    })
  );

  body.position.y = 0.8;
  car.add(body);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.8, 1.8),
    new THREE.MeshStandardMaterial({
      color: 0x9bc9df,
      metalness: 0.2,
      roughness: 0.2
    })
  );

  cabin.position.set(0, 1.5, -0.2);
  car.add(cabin);

  const wheels = [];

  for (const x of [-1.05, 1.05]) {
    for (const z of [-1.25, 1.25]) {
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, 0.25, 20),
        new THREE.MeshStandardMaterial({ color: 0x151515 })
      );

      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.4, z);
      car.add(wheel);
      wheels.push(wheel);
    }
  }

  const indicators = [];

  for (const x of [-0.85, 0.85]) {
    for (const z of [-2.01, 2.01]) {
      const light = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.16, 0.08),
        new THREE.MeshStandardMaterial({
          color: 0xff8800,
          emissive: 0xff8800,
          emissiveIntensity: 0
        })
      );

      light.position.set(x, 0.85, z);
      car.add(light);

      indicators.push({
        light,
        side: x < 0 ? 'left' : 'right'
      });
    }
  }

  return car;
}

// =====================================
// START GAME
// =====================================

async function startGame() {

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 100, 400);

  const camera = new THREE.PerspectiveCamera(
    70,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

  camera.position.set(0, 6, 12);

  const renderer = new THREE.WebGLRenderer({ antialias: true });

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;

  document.body.appendChild(renderer.domElement);

  await createEnvironment(scene);

  const car = createCar();
  scene.add(car);

  // =====================================
  // MINIMAP
  // =====================================

  const originLat = 46.53;
  const originLon = 6.63;
  const metersPerDegree = 111320;
  const longitudeScale = Math.cos(originLat * Math.PI / 180);

  const minimapElement = document.getElementById('minimap');

  let miniMap;

  if (minimapElement._leaflet_id) {
    miniMap = minimapElement._leaflet_map;

    if (!miniMap) {
      console.warn('Previous minimap found; reusing its container is not possible.');
    }
  }

  if (!miniMap) {
    miniMap = L.map('minimap', {
      zoomControl: true
    }).setView([originLat, originLon], 15);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(miniMap);
  }

  miniMap.invalidateSize();

  const carMarker = L.circleMarker(
    [originLat, originLon],
    {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: '#ed963e',
      fillOpacity: 1
    }
  ).addTo(miniMap);

  function updateMiniMap() {
    const latitude = originLat - car.position.z / metersPerDegree;

    const longitude = originLon +
      car.position.x / (metersPerDegree * longitudeScale);

    const position = [latitude, longitude];

    carMarker.setLatLng(position);
    miniMap.panTo(position, { animate: false });
  }

  // =====================================
  // CONTROLS
  // =====================================

  const keys = {};

  window.addEventListener('keydown', event => {
    keys[event.key.toLowerCase()] = true;
  });

  window.addEventListener('keyup', event => {
    keys[event.key.toLowerCase()] = false;
  });

  let speed = 0;

  // Vehicle tuning
  const MAX_SPEED = 3.5;
  const MAX_REVERSE = 1.2;
  const ACCELERATION = 0.035;
  const BRAKING = 0.075;
  const FRICTION = 0.012;

  // Indicators
  let indicator = 'off';
  let indicatorTimer = 0;
  let indicatorOn = false;

  function toggleIndicator(side) {
    indicator = indicator === side ? 'off' : side;
  }

  window.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();

    if (key === 'q') toggleIndicator('left');
    if (key === 'e') toggleIndicator('right');

    if (key === 'h') {
      indicator = indicator === 'hazard' ? 'off' : 'hazard';
    }
  });

  const speedDisplay = document.getElementById('speed');

  // =====================================
  // GAME LOOP
  // =====================================

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);

    const delta = Math.min(clock.getDelta(), 0.05);
    const frameScale = delta * 60;

    // Acceleration
    if (keys.w || keys.arrowup) {
      speed += ACCELERATION * frameScale;
    } else if (keys.s || keys.arrowdown) {
      speed -= BRAKING * frameScale;
    } else {
      // Natural rolling resistance
      if (speed > 0) {
        speed = Math.max(0, speed - FRICTION * frameScale);
      } else if (speed < 0) {
        speed = Math.min(0, speed + FRICTION * frameScale);
      }
    }

    // Handbrake
    if (keys.space) {
      speed *= Math.pow(0.85, frameScale);
    }

    speed = THREE.MathUtils.clamp(
      speed,
      -MAX_REVERSE,
      MAX_SPEED
    );

    // Steering
    if (Math.abs(speed) > 0.05) {
      const steering = 0.025 * frameScale;
      const speedFactor = Math.min(Math.abs(speed) / 1.5, 1);

      if (keys.a || keys.arrowleft) {
        car.rotation.y += steering * speedFactor * Math.sign(speed);
      }

      if (keys.d || keys.arrowright) {
        car.rotation.y -= steering * speedFactor * Math.sign(speed);
      }
    }

    // Move car
    car.translateZ(-speed * frameScale);

    // Wheel rotation
    car.children.forEach(child => {
      if (child.geometry?.type === 'CylinderGeometry') {
        child.rotation.x += speed * frameScale * 0.5;
      }
    });

    // Camera follow
    const targetCamera = new THREE.Vector3(
      car.position.x + Math.sin(car.rotation.y) * 12,
      car.position.y + 6,
      car.position.z + Math.cos(car.rotation.y) * 12
    );

    camera.position.lerp(targetCamera, 0.08 * frameScale);
    camera.lookAt(car.position);

    // Speedometer
    if (speedDisplay) {
      speedDisplay.textContent = Math.round(Math.abs(speed) * 80);
    }

    updateMiniMap();

    // Indicators
    indicatorTimer += frameScale;

    if (indicatorTimer >= 30) {
      indicatorTimer = 0;
      indicatorOn = !indicatorOn;
    }

    car.userData.indicators?.forEach(() => {});

    // Indicator meshes
    const indicatorMeshes = car.children.filter(
      child => child.geometry?.type === 'BoxGeometry' &&
        child.material?.emissive
    );

    indicatorMeshes.forEach(light => {
      const isLeft = light.position.x < 0;

      const active =
        indicator === 'hazard' ||
        (indicator === 'left' && isLeft) ||
        (indicator === 'right' && !isLeft);

      light.material.emissiveIntensity =
        active && indicatorOn ? 3 : 0;
    });

    renderer.render(scene, camera);
  }

  animate();

  // Resize
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  document.getElementById('loading').style.display = 'none';
}

// =====================================
// GARAGE AND DRIVE BUTTON
// =====================================

createGaragePreview();

const driveButton = document.getElementById('drive-button');

if (driveButton) {
  driveButton.addEventListener('click', async () => {
    driveButton.disabled = true;

    try {
      document.getElementById('garage-screen').style.display = 'none';
      await startGame();
    } catch (error) {
      console.error('Could not start BALDRIVE:', error);
      document.getElementById('garage-screen').style.display = 'flex';
      driveButton.disabled = false;
    }
  });
} else {
  console.error('DRIVE button not found!');
}

// ========================================
// BALDRIVE — HESS SWISSTROLLEY 3
// ========================================

const trolleyLoader = new ColladaLoader();

let swisstrolley = null;
let trolleyModelReady = false;

const trolleyGroup = new THREE.Group();

scene.add(trolleyGroup);

trolleyLoader.load(
  './models/swisstrolley3/swisstrolley.dae',

  (collada) => {
    swisstrolley = collada.scene;
    console.log("SWISSTROLLEY MODEL INSPECTION");

swisstrolley.traverse((object) => {
  if (object.isMesh) {
    console.log(
      "Mesh:",
      object.name,
      "Materials:",
      object.material?.name
    );
  }
});

const modelBounds = new THREE.Box3().setFromObject(swisstrolley);
console.log("Dimensions:", modelBounds.getSize(new THREE.Vector3()));

    // Model appearance
    swisstrolley.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;

        if (object.material) {
          object.material.side = THREE.DoubleSide;
        }
      }
    });

    // Adjust model size if necessary
    const box = new THREE.Box3().setFromObject(swisstrolley);
    const size = box.getSize(new THREE.Vector3());

    const targetLength = 24.7;
    const scale = targetLength / Math.max(size.x, size.y, size.z);

    swisstrolley.scale.setScalar(scale);

    // Centre model
    const scaledBox = new THREE.Box3().setFromObject(swisstrolley);
    const center = scaledBox.getCenter(new THREE.Vector3());

    swisstrolley.position.sub(center);

    trolleyGroup.add(swisstrolley);

    trolleyModelReady = true;

    console.log('HESS Swisstrolley 3 loaded!');
  },

  (progress) => {
    if (progress.total) {
      console.log(
        'Loading trolley:',
        Math.round(progress.loaded / progress.total * 100) + '%'
      );
    }
  },

  (error) => {
    console.error('Could not load Swisstrolley:', error);
  }
);
