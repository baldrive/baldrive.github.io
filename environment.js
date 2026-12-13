import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
export function createEnvironment(scene) {
  //Ground
  const ground = new THREE.mesh(
    new THREE.PlaneGeometry(500, 500),
    new THREE.MeshStandardMaterial({ color: 0x687b60})
  );

  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  scene.add(ground);

  //Roads
  function makeRoad(x, z, width, length, rotation = 0) {
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshStandardMaterial({ color: 0x35383d})
    );

    road.rotation.x = -Math.PI / 2;
    road.rotation.z = rotation;
    road.position.set(x, 0, z);
    scene.add(road);
  }
  //Main roads
  makeRoad(0, 0, 12, 300);
  makeRoad(0, 0, 300, 12, Math.PI / 2);

  //Buildings
  function makeBuilding(x, z, width, height, depth) {
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth), 
      new THREE.MeshStandardMaterial({
        color: 0xd5c5aa
      })
    );
    building.position.set(x, height / 2, z);
    scene.add(building);
  }

  for (let i = -100; i <= 100; i += 30) {
    makeBuilding(-22, i, 18, 18, 20);
    makeBuilding(22, i, 18, 25, 20);
    makeBuilding(i, -22, 20, 15, 18);
    makeBuilding(i, 22, 20, 20, 18);
  }

  //Lighting
  const sunlight = new THREE.DirectionalLight(0xffffff, 2);
  sunlight.postion.set(50, 100, 50);
  scene.ad(sunlight);

  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
}






    
