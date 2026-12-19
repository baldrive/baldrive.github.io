
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { ColladaLoader } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/ColladaLoader.js';
import { createEnvironment } from './environment.js';

// ========================================
// BALDRIVE — CONFIGURATION
// ========================================

const MODEL_PATH = './models/3d-model.dae';
const MODEL_LENGTH = 18.5;

const ORIGIN_LAT = 46.53;
const ORIGIN_LON = 6.63;

const METERS_PER_DEGREE = 111320;
const LONGITUDE_SCALE = Math.cos(ORIGIN_LAT * Math.PI / 180);

// Vehicle speed is measured in metres per second.
const MAX_SPEED = 14;
const MAX_REVERSE = 4;
const ACCELERATION = 2.2;
const BRAKING = 4.5;
const FRICTION = 0.8;

let gameStarted = false;

// ========================================
// LOAD HESS SWISSTROLLEY 3
// ========================================

async function loadSwisstrolley() {
    const loader = new ColladaLoader();

    console.log('Loading HESS Swisstrolley 3...');

    const collada = await loader.loadAsync(MODEL_PATH);
    const model = collada.scene;

    model.traverse(object => {
        if (!object.isMesh) return;

        object.castShadow = true;
        object.receiveShadow = true;

        if (Array.isArray(object.material)) {
            object.material.forEach(material => {
                material.side = THREE.DoubleSide;
            });
        } else if (object.material) {
            object.material.side = THREE.DoubleSide;
        }
    });

    // Inspect model
    console.log('SWISSTROLLEY MODEL INSPECTION');

    model.traverse(object => {
        if (object.isMesh) {
            console.log(
                'Mesh:',
                object.name,
                'Material:',
                object.material?.name
            );
        }
    });

    // Calculate model dimensions
    const originalBounds = new THREE.Box3().setFromObject(model);
    const originalSize = originalBounds.getSize(new THREE.Vector3());

    console.log('Original dimensions:', originalSize);

    // Scale the model to realistic bus length
    const horizontalLength = Math.max(originalSize.x, originalSize.z);
    const scale = MODEL_LENGTH / horizontalLength;

    model.scale.setScalar(scale);

    // Centre the model and put its wheels on the ground
    const scaledBounds = new THREE.Box3().setFromObject(model);
    const center = scaledBounds.getCenter(new THREE.Vector3());

    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBounds.min.y;

    // If the longest axis was X, rotate it to face along Z
    if (originalSize.x > originalSize.z) {
        model.rotation.y = Math.PI / 2;
    }

    const vehicle = new THREE.Group();
    vehicle.add(model);

    // Get dimensions after orientation
    const bounds = new THREE.Box3().setFromObject(vehicle);
    const size = bounds.getSize(new THREE.Vector3());

    vehicle.userData.length = size.z;
    vehicle.userData.width = size.x;

    // Add functional indicator lights
    const indicators = [];

    for (const x of [-1, 1]) {
        for (const z of [-1, 1]) {
            const material = new THREE.MeshStandardMaterial({
                color: 0xff9900,
                emissive: 0xff7700,
                emissiveIntensity: 0,
                toneMapped: false
            });

            const light = new THREE.Mesh(
                new THREE.SphereGeometry(0.11, 12, 8),
                material
            );

            light.position.set(
                x * size.x * 0.38,
                Math.max(0.6, size.y * 0.45),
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

    console.log('HESS Swisstrolley 3 loaded!');
    console.log('Final dimensions:', size);

    return vehicle;
}

// ========================================
// GARAGE PREVIEW
// ========================================

async function createGaragePreview() {
    const container = document.getElementById('garage-preview');

    if (!container) {
        console.error('garage-preview element not found!');
        return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x18283b);

    const camera = new THREE.PerspectiveCamera(
        45,
        container.clientWidth / Math.max(container.clientHeight, 1),
        0.1,
        200
    );

    camera.position.set(9, 5, 11);
    camera.lookAt(0, 2, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });

    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;

    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 1.5));

    const light = new THREE.DirectionalLight(0xffffff, 2.5);
    light.position.set(8, 12, 8);
    light.castShadow = true;
    scene.add(light);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(100, 100),
        new THREE.MeshStandardMaterial({ color: 0x303b49 })
    );

    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.03;
    floor.receiveShadow = true;
    scene.add(floor);

    try {
        const trolley = await loadSwisstrolley();
        scene.add(trolley);

        const bounds = new THREE.Box3().setFromObject(trolley);
        const size = bounds.getSize(new THREE.Vector3());

        camera.position.set(
            size.z * 0.65,
            size.y * 0.8 + 3,
            size.z * 0.85
        );

        camera.lookAt(0, size.y / 2, 0);

        function animatePreview() {
            if (!container.isConnected) return;

            requestAnimationFrame(animatePreview);

            trolley.rotation.y += 0.0025;
            renderer.render(scene, camera);
        }

        animatePreview();

    } catch (error) {
        console.error('Garage trolley loading failed:', error);
    }
}

// ========================================
// MINIMAP
// ========================================

function createMiniMap() {
    const element = document.getElementById('minimap');

    if (!element) {
        console.warn('Minimap element not found.');
        return null;
    }

    if (typeof L === 'undefined') {
        console.error('Leaflet has not been loaded!');
        return null;
    }

    // Reuse an existing map instead of initializing it twice
    if (window.baldriveMiniMap) {
        window.baldriveMiniMap.invalidateSize();
        return window.baldriveMiniMap;
    }

    if (element._leaflet_id) {
        console.error(
            'Minimap was initialized elsewhere. Store its map as window.baldriveMiniMap.'
        );
        return null;
    }

    const map = L.map(element, {
        zoomControl: true
    }).setView([ORIGIN_LAT, ORIGIN_LON], 15);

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

        camera.position.set(0, 7, 16);

        renderer = new THREE.WebGLRenderer({ antialias: true });

        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        document.body.appendChild(renderer.domElement);

        // Lighting
        scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.5));

        const sunlight = new THREE.DirectionalLight(0xffffff, 2);
        sunlight.position.set(100, 150, 100);
        sunlight.castShadow = true;
        scene.add(sunlight);

        // Load Lausanne environment
        console.log('Loading Lausanne environment...');
        await createEnvironment(scene);
        console.log('Lausanne environment loaded.');

        // Load actual trolley model
        const trolley = await loadSwisstrolley();
        scene.add(trolley);

        const car = trolley;

        // ====================================
        // MINIMAP MARKER
        // ====================================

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
        // KEYBOARD CONTROLS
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

            if (
                key === ' ' ||
                key.startsWith('arrow')
            ) {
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

        // ====================================
        // SPEED DISPLAY
        // ====================================

        const speedDisplay = document.getElementById('speed');

        // ====================================
        // GAME LOOP
        // ====================================

        const clock = new THREE.Clock();

        let animationFrame;

        function animate() {
            animationFrame = requestAnimationFrame(animate);

            const delta = Math.min(clock.getDelta(), 0.05);

            // Acceleration
            if (keys.w || keys.arrowup) {
                speed += ACCELERATION * delta;
            } else if (keys.s || keys.arrowdown) {
                speed -= BRAKING * delta;
            } else {
                // Rolling resistance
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

            // Move trolley
            car.translateZ(-speed * delta);

            // Follow camera
            const followDistance = 16;

            const targetCamera = new THREE.Vector3(
                car.position.x +
                    Math.sin(car.rotation.y) * followDistance,
                car.position.y + 7,
                car.position.z +
                    Math.cos(car.rotation.y) * followDistance
            );

            camera.position.lerp(targetCamera, 1 - Math.pow(0.001, delta));

            const lookTarget = car.position.clone();
            lookTarget.y += 2.5;

            camera.lookAt(lookTarget);

            // Speedometer in km/h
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

        // ====================================
        // RESIZE
        // ====================================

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

        // ====================================
        // LOADING COMPLETE
        // ====================================

        const loading = document.getElementById('loading');

        if (loading) {
            loading.style.display = 'none';
        }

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

            if (garage) {
                garage.style.display = 'none';
            }

            await startGame();

        } catch (error) {
            console.error('Could not start BALDRIVE:', error);

            const garage = document.getElementById('garage-screen');

            if (garage) {
                garage.style.display = 'flex';
            }

            driveButton.disabled = false;
        }
    });
} else {
    console.error('DRIVE button not found!');
}
