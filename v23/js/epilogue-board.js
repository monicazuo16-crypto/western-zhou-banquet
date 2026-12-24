// Final gallery: bilingual curatorial epilogue, mounted on the vacated right wall.
export function installEpilogueBoard(scene, THREE) {
  if (scene.getObjectByName('museum-epilogue-board')) return;
  const group = new THREE.Group();
  group.name = 'museum-epilogue-board';
  group.position.set(7.50, 6.30, -44.50);
  group.rotation.y = -Math.PI / 2;
  const backing = new THREE.Mesh(new THREE.BoxGeometry(6.70, 7.40, .12),
    new THREE.MeshBasicMaterial({ color: 0x392b23, toneMapped: false }));
  group.add(backing);
  const texture = new THREE.TextureLoader().load(new URL('../assets/epilogue-board.png', import.meta.url).href);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(6.684, 7.384),
    new THREE.MeshBasicMaterial({map: texture, toneMapped: false}));
  front.name = 'epilogue-text-surface';
  front.position.z = .061;
  group.add(front);
  scene.add(group);
}
