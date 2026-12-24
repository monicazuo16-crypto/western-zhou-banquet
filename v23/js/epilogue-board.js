// Final gallery: transparent lettering on the original red plaster wall.
export function installEpilogueBoard(scene, THREE) {
  if (scene.getObjectByName('museum-epilogue-board')) return;
  const group = new THREE.Group();
  group.name = 'museum-epilogue-board';
  group.position.set(7.56, 6.30, -44.50);
  group.rotation.y = -Math.PI / 2;
  const texture = new THREE.TextureLoader().load(new URL('../assets/epilogue-board.png?v=2', import.meta.url).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(6.70, 7.8725),
    new THREE.MeshBasicMaterial({map: texture, transparent:true, alphaTest:.02, depthWrite:false, toneMapped:false}));
  front.name = 'epilogue-text-surface';
  group.add(front);
  scene.add(group);
}
