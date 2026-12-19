
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { ColladaLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/ColladaLoader.js';
import { createEnvironment } from './environment.js';

// ========================================
// BALDRIVE CONFIGURATION
// ========================================

const MODEL_PATH = './models/3d-model.dae';
const MODEL_LENGTH = 18.5;

const ORIGIN_LAT = 46.53;
const ORIGIN_LON = 6.63;

const METERS_PER_DEGREE = 111320;
const LONGITUDE_SCALE = Math.cos(ORIGIN_LAT * Math.PI / 180);

const MAX_SPEED = 14;
const MAX_REVERSE = 4;
const ACCELERATION = 2.2;
const BRAKING = 4.5;
const FRICTION = 0.8;

let gameStarted = false;

// ========================================
// LOAD AND PREPARE TROLLEY
// ========================================

async function loadSwisstrolley() {
    console.log('Loading HESS Swisstrolley 3...');

    const loader = new ColladaLoader();
    const collada = await loader.loadAsync(MODEL_PATH);

    const originalModel = collada.scene;

    if (!originalModel || originalModel.children.length === 0) {
        throw new Error('The Collada model contains no visible objects.');
    }

    // Preserve the original model hierarchy.
    const model = originalModel;

    // Apply materials only where necessary.
    let meshCount = 0;

    model.traverse(object => {
        if (!object.isMesh) return;

        meshCount++;

        console.log('Inspecting mesh:', object.name);

        object.visible = true;
        object.castShadow = true;
        object.receiveShadow = true;

        if (!object.geometry || !object.geometry.attributes.position) {
            console.warn('Mesh has no position geometry:', object.name);
            return;
        }

        // Keep original materials whenever possible.
        if (!object.material) {
            object.material = new THREE.MeshStandardMaterial({
                color: 0xcbd5df,
                roughness: 0.75,
                metalness: 0.1,
                side: THREE.DoubleSide
            });
        }

        const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];

        materials.forEach(material => {
            if (!material) return;
            material.side = THREE.DoubleSide;
            material.needsUpdate = true;
        });

        console.log(
            'Geometry vertices:',
            object.geometry.attributes.position.count
        );
    });

    console.log('Total meshes:', meshCount);

    if (meshCount === 0) {
        throw new Error('No mesh objects were found in the trolley model.');
    }

    // ====================================
    // CORRECT MODEL ORIENTATION
    // ====================================

    const vehicle = new THREE.Group();
    vehicle.name = 'HESS Swisstrolley 3';

    vehicle.add(model);

    vehicle.updateMatrixWorld(true);

    let bounds = new THREE.Box3().setFromObject(vehicle);

    let size = bounds.getSize(new THREE.Vector3());

    console.log('Original model dimensions:', size);

    // Rotate the model so its longest horizontal axis is Z.
    if (size.x > size.z) {
        model.rotation.y = Math.PI / 2;
    }

    vehicle.updateMatrixWorld(true);

    bounds = new THREE.Box3().setFromObject(vehicle);
    size = bounds.getSize(new THREE.Vector3());

    // ====================================
    // CORRECT SCALING
    // ====================================

    const originalLength = Math.max(size.x, size.z);

    if (!Number.isFinite(originalLength) || originalLength <= 0) {
        throw new Error('Invalid model dimensions.');
    }

    const scale = MODEL_LENGTH / originalLength;

    vehicle.scale.setScalar(scale);

    vehicle.updateMatrixWorld(true);

    bounds = new THREE.Box3().setFromObject(vehicle);
    size = bounds.getSize(new THREE.Vector3());

    // Centre horizontally.
    const center = bounds.getCenter(new THREE.Vector3());

    vehicle.position.x = -center.x;
    vehicle.position.z = -center.z;

    // Place lowest point at ground level.
    vehicle.position.y = -bounds.min.y;

    vehicle.updateMatrixWorld(true);

    bounds = new THREE.Box3().setFromObject(vehicle);
    size = bounds.getSize(new THREE.Vector3());

    console.log('FINAL TROLLEY DIMENSIONS:', {
        length: size.z,
        width: size.x,
        height: size.y
    });

    // ====================================
    // INDICATOR LIGHTS
    // ====================================

    const indicators = [];

    for (const x of [-1, 1]) {
        for (const z of [-1, 1]) {
            const material = new THREE.MeshStandardMaterial({
                color: 0xff9900,
                emissive: 0xff7700,
                emissiveIntensity: 0
            });

            const light = new THREE.Mesh(
                new THREE.SphereGeometry(0.11, 12, 8),
                material
            );

            light.position.set(
                x * size.x * 0.38,
                size.y * 0.45,
                z * (size.z / 2 + 0.03)
            );

            vehicle.add(light);

            indicators.push({
                mesh: light,
                side: x < 0 ? 'left' : 'right'
            });
        }
    }

    vehicle.userData.indicators = indicators;
    vehicle.userData.length = size.z;
    vehicle.userData.width = size.x;
    vehicle.userData.height = size.y;

    return vehicle;
}

// ========================================
// GARAGE PREVIEW
// ========================================

async function createGaragePreview() {
    const container = document.getElementById('garage-preview');

    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x18283b);

    const camera = new THREE.PerspectiveCamera(
        45,
        container.clientWidth / Math.max(container.clientHeight, 1),
        0.1,
        500
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true });

    renderer.setSize(
        container.clientWidth,
        Math.max(container.clientHeight, 1)
    );

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;

    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2));

    const light = new THREE.DirectionalLight(0xffffff, 2.5);
    light.position.set(10, 15, 10);
    scene.add(light);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(100, 100),
        new THREE.MeshStandardMaterial({ color: 0x303b49 })
    );

    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.03;
    scene.add(floor);

    try {
        const trolley = await loadSwisstrolley();

        scene.add(trolley);

        const size = trolley.userData;

        const distance = 27;

        camera.position.set(
            distance,
            13,
            distance
        );

        camera.lookAt(0, size.height / 2, 0);

        function animatePreview() {
            if (!container.isConnected) return;

            requestAnimationFrame(animatePreview);

            trolley.rotation.y += 0.002;
            renderer.render(scene, camera);
        }

        animatePreview();

    } catch (error) {
        console.error('Garage preview failed:', error);
    }
}

// ========================================
// MINIMAP
// ========================================

function createMiniMap() {
    const element = document.getElementById('minimap');

    if (!element || typeof L === 'undefined') return null;

    if (window.baldriveMiniMap) {
        window.baldriveMiniMap.invalidateSize();
        return window.baldriveMiniMap;
    }

    if (element._leaflet_id) return null;

    const map = L.map(element).setView(
        [ORIGIN_LAT, ORIGIN_LON],
        15
    );

    L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
            attribution: '&copy; OpenStreetMap contributors',
            maxZoom: 19
        }
    ).addTo(map);

    window.baldriveMiniMap = map;

    return map;
}

// ========================================
// START GAME
// ========================================

async function startGame() {
    if (gameStarted) return;

    gameStarted = true;

    let renderer;

    try {
        const scene = new THREE.Scene();

        scene.background = new THREE.Color(0x87ceeb);
        scene.fog = new THREE.Fog(0x87ceeb, 150, 800);

        const camera = new THREE.PerspectiveCamera(
            70,
            window.innerWidth / window.innerHeight,
            0.1,
            2000
        );

        renderer = new THREE.WebGLRenderer({ antialias: true });

        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;

        document.body.appendChild(renderer.domElement);

        scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.5));

        const sunlight = new THREE.DirectionalLight(0xffffff, 2);
        sunlight.position.set(100, 150, 100);
        sunlight.castShadow = true;
        scene.add(sunlight);

        console.log('Loading Lausanne environment...');

        await createEnvironment(scene);

        console.log('Lausanne environment loaded.');

        const trolley = await loadSwisstrolley();

        scene.add(trolley);

        const car = trolley;

        // Start at the origin.
        car.position.set(0, 0, 0);

        const miniMap = createMiniMap();

        let carMarker = null;

        if (miniMap) {
            carMarker = L.circleMarker(
                [ORIGIN_LAT, ORIGIN_LON],
                {
                    radius: 7,
                    color: '#ffffff',
                    weight: 2,
                    fillColor: '#ed963e',
                    fillOpacity: 1
                }
            ).addTo(miniMap);
        }

        function updateMiniMap() {
            if (!miniMap || !carMarker) return;

            const latitude =
                ORIGIN_LAT - car.position.z / METERS_PER_DEGREE;

            const longitude =
                ORIGIN_LON +
                car.position.x /
                (METERS_PER_DEGREE * LONGITUDE_SCALE);

            const position = [latitude, longitude];

            carMarker.setLatLng(position);
            miniMap.panTo(position, { animate: false });
        }

        // ====================================
        // CONTROLS
        // ====================================

        const keys = {};
        let speed = 0;

        let indicator = 'off';
        let indicatorTimer = 0;
        let indicatorOn = false;

        function toggleIndicator(side) {
            indicator = indicator === side ? 'off' : side;
        }

        function onKeyDown(event) {
            const key = event.key.toLowerCase();

            if (key === ' ' || key.startsWith('arrow')) {
                event.preventDefault();
            }

            keys[key] = true;

            if (event.repeat) return;

            if (key === 'q') toggleIndicator('left');
            if (key === 'e') toggleIndicator('right');

            if (key === 'h') {
                indicator = indicator === 'hazard' ? 'off' : 'hazard';
            }
        }

        function onKeyUp(event) {
            keys[event.key.toLowerCase()] = false;
        }

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        const speedDisplay = document.getElementById('speed');

        // ====================================
        // CAMERA
        // ====================================

        const busHeight = trolley.userData.height;

        camera.position.set(0, busHeight + 7, 18);

        const clock = new THREE.Clock();

        function animate() {
            requestAnimationFrame(animate);

            const delta = Math.min(clock.getDelta(), 0.05);

            // Acceleration
            if (keys.w || keys.arrowup) {
                speed += ACCELERATION * delta;
            } else if (keys.s || keys.arrowdown) {
                speed -= BRAKING * delta;
            } else {
                if (speed > 0) {
                    speed = Math.max(0, speed - FRICTION * delta);
                } else if (speed < 0) {
                    speed = Math.min(0, speed + FRICTION * delta);
                }
            }

            // Handbrake
            if (keys[' ']) {
                speed *= Math.pow(0.08, delta);
            }

            speed = THREE.MathUtils.clamp(
                speed,
                -MAX_REVERSE,
                MAX_SPEED
            );

            // Steering
            if (Math.abs(speed) > 0.15) {
                const steeringSpeed = 0.65;
                const speedFactor = Math.min(Math.abs(speed) / 3, 1);
                const direction = Math.sign(speed);

                if (keys.a || keys.arrowleft) {
                    car.rotation.y +=
                        steeringSpeed * speedFactor * direction * delta;
                }

                if (keys.d || keys.arrowright) {
                    car.rotation.y -=
                        steeringSpeed * speedFactor * direction * delta;
                }
            }

            car.translateZ(-speed * delta);

            // Follow camera
            const followDistance = 20;

            const targetCamera = new THREE.Vector3(
                car.position.x +
                    Math.sin(car.rotation.y) * followDistance,
                car.position.y + busHeight + 7,
                car.position.z +
                    Math.cos(car.rotation.y) * followDistance
            );

            camera.position.lerp(
                targetCamera,
                1 - Math.pow(0.001, delta)
            );

            const lookTarget = car.position.clone();
            lookTarget.y += busHeight * 0.55;

            camera.lookAt(lookTarget);

            if (speedDisplay) {
                speedDisplay.textContent = Math.round(
                    Math.abs(speed) * 3.6
                );
            }

            // Indicators
            indicatorTimer += delta;

            if (indicatorTimer >= 0.5) {
                indicatorTimer = 0;
                indicatorOn = !indicatorOn;
            }

            car.userData.indicators.forEach(item => {
                const active =
                    indicator === 'hazard' ||
                    indicator === item.side;

                item.mesh.material.emissiveIntensity =
                    active && indicatorOn ? 3 : 0;
            });

            updateMiniMap();

            renderer.render(scene, camera);
        }

        animate();

        // Resize
        function onResize() {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();

            renderer.setSize(
                window.innerWidth,
                window.innerHeight
            );

            if (miniMap) miniMap.invalidateSize();
        }

        window.addEventListener('resize', onResize);

        const loading = document.getElementById('loading');

        if (loading) loading.style.display = 'none';

        console.log('BALDRIVE is ready!');

    } catch (error) {
        gameStarted = false;

        if (renderer) {
            renderer.dispose();
            renderer.domElement.remove();
        }

        throw error;
    }
}

// ========================================
// GARAGE AND DRIVE BUTTON
// ========================================

createGaragePreview();

const driveButton = document.getElementById('drive-button');

if (driveButton) {
    driveButton.addEventListener('click', async () => {
        driveButton.disabled = true;

        try {
            const garage = document.getElementById('garage-screen');

            if (garage) garage.style.display = 'none';

            await startGame();

        } catch (error) {
            console.error('Could not start BALDRIVE:', error);

            const garage = document.getElementById('garage-screen');

            if (garage) garage.style.display = 'flex';

            driveButton.disabled = false;
        }
    });
} else {
    console.error('DRIVE button not found!');
}
