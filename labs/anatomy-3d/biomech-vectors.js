import * as THREE from 'three';

/**
 * Renders 3D skeletal landmarks (points), kinematic axes (lines),
 * CoM plumb line, Ground Reaction Forces (GRF), and Glenohumeral Torque Arc.
 */
export class BiomechVectors3D {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'BiomechVectors3D';

    // Sub-group 1: Skeletal Points & Kinematic Lines (Pontos e Retas)
    this.skeletonLinesGroup = new THREE.Group();
    this.skeletonLinesGroup.name = 'SkeletalPointsAndLines';
    this.root.add(this.skeletonLinesGroup);

    // Sub-group 2: Force & Torque Vectors (Vetores de Força & Torque)
    this.forceVectorsGroup = new THREE.Group();
    this.forceVectorsGroup.name = 'ForceAndTorqueVectors';
    this.root.add(this.forceVectorsGroup);

    this._jointNodes = new Map();
    this._buildJointNodes();
    this._buildKinematicLines();
    this._buildForceVectors();
  }

  _buildJointNodes() {
    const nodeGeo = new THREE.SphereGeometry(0.032, 16, 16);
    const landmarks = [
      { id: 'wristL', color: '#00E5FF' },
      { id: 'wristR', color: '#00E5FF' },
      { id: 'elbowL', color: '#F5B841' },
      { id: 'elbowR', color: '#F5B841' },
      { id: 'shoulderL', color: '#FF2A4B' },
      { id: 'shoulderR', color: '#FF2A4B' },
      { id: 'pelvis', color: '#10B981' },
      { id: 'com', color: '#FF2A4B' }
    ];

    for (const lm of landmarks) {
      const mat = new THREE.MeshBasicMaterial({
        color: lm.color,
        depthTest: false,
        transparent: true,
        opacity: 0.95
      });
      const mesh = new THREE.Mesh(nodeGeo, mat);
      mesh.renderOrder = 20;
      mesh.userData.landmarkId = lm.id;
      this.skeletonLinesGroup.add(mesh);
      this._jointNodes.set(lm.id, mesh);
    }
  }

  _buildKinematicLines() {
    const makeLine = (color, dashed = false) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, 0.1, 0)
      ]);
      const mat = dashed
        ? new THREE.LineDashedMaterial({
            color,
            dashSize: 0.04,
            gapSize: 0.025,
            depthTest: false,
            transparent: true,
            opacity: 0.9
          })
        : new THREE.LineBasicMaterial({
            color,
            depthTest: false,
            transparent: true,
            opacity: 0.92
          });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 19;
      this.skeletonLinesGroup.add(line);
      return line;
    };

    // Kinematic chain segments (retas entre articulações)
    this.lineArmL = makeLine('#00E5FF', false);      // Wrist -> Elbow -> Shoulder (L)
    this.lineArmR = makeLine('#00E5FF', false);      // Wrist -> Elbow -> Shoulder (R)
    this.lineShoulderAxis = makeLine('#FF2A4B', false); // Shoulder L <-> Shoulder R
    this.lineSpineAxis = makeLine('#10B981', false);    // Mid-Shoulder -> Pelvis
    this.lineLeanRef = makeLine('#F5B841', true);       // Vertical reference from Wrist (lean angle)
    this.lineComPlumb = makeLine('#FF2A4B', true);      // CoM vertical plumb line to floor
  }

  _buildForceVectors() {
    // GRF upward arrows at wrists
    this.grfL = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.45, 0x00e5ff, 0.09, 0.05);
    this.grfR = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.45, 0x00e5ff, 0.09, 0.05);
    // Gravity downward arrow from CoM
    this.gravityArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.52, 0xff2a4b, 0.1, 0.055);

    this.forceVectorsGroup.add(this.grfL, this.grfR, this.gravityArrow);

    // Glenohumeral Torque Arc (around shoulder axis)
    const arcGeo = new THREE.TorusGeometry(0.18, 0.012, 12, 48, Math.PI * 1.15);
    const arcMat = new THREE.MeshBasicMaterial({
      color: '#FF2A4B',
      transparent: true,
      opacity: 0.88,
      depthTest: false
    });
    this.torqueArcL = new THREE.Mesh(arcGeo, arcMat);
    this.torqueArcR = new THREE.Mesh(arcGeo, arcMat.clone());
    this.torqueArcL.renderOrder = 18;
    this.torqueArcR.renderOrder = 18;
    this.forceVectorsGroup.add(this.torqueArcL, this.torqueArcR);
  }

  _setLinePoints(line, points) {
    line.geometry.setFromPoints(points);
    if (line.material.isLineDashedMaterial) {
      line.computeLineDistances();
    }
  }

  /**
   * Updates all 3D points, kinematic lines, and force/torque vectors
   * from the current AnatomyLoader mesh world positions.
   */
  updateFromAnatomy(loader, torqueNm = 240, leanDeg = 52) {
    const getPos = (name, fallback) => {
      const list = loader.meshMap.get(name);
      if (!list || list.length === 0) return fallback.clone();
      const box = new THREE.Box3();
      for (const m of list) box.expandByObject(m);
      const center = new THREE.Vector3();
      box.getCenter(center);
      return center;
    };

    const getSidePos = (name, sideIndex, fallback) => {
      const list = loader.meshMap.get(name);
      if (!list || list.length === 0) return fallback.clone();
      const target = list[Math.min(sideIndex, list.length - 1)];
      const box = new THREE.Box3().setFromObject(target);
      const center = new THREE.Vector3();
      box.getCenter(center);
      return center;
    };

    const wristL = getSidePos('Wrist_carpals', 0, new THREE.Vector3(0, 0.12, -0.22));
    const wristR = getSidePos('Wrist_carpals', 1, new THREE.Vector3(0, 0.12, 0.22));
    const elbowL = getSidePos('Distal_biceps_tendon', 0, new THREE.Vector3(0.12, 0.42, -0.22));
    const elbowR = getSidePos('Distal_biceps_tendon', 1, new THREE.Vector3(0.12, 0.42, 0.22));
    const shoulderL = getSidePos('Glenohumeral_capsule', 0, new THREE.Vector3(0.28, 0.72, -0.22));
    const shoulderR = getSidePos('Glenohumeral_capsule', 1, new THREE.Vector3(0.28, 0.72, 0.22));
    const pelvis = getPos('Pelvis_sacrum', new THREE.Vector3(-0.35, 0.74, 0));

    const midShoulder = new THREE.Vector3().addVectors(shoulderL, shoulderR).multiplyScalar(0.5);
    const com = new THREE.Vector3().lerpVectors(midShoulder, pelvis, 0.48);

    // Position joint nodes
    this._jointNodes.get('wristL').position.copy(wristL);
    this._jointNodes.get('wristR').position.copy(wristR);
    this._jointNodes.get('elbowL').position.copy(elbowL);
    this._jointNodes.get('elbowR').position.copy(elbowR);
    this._jointNodes.get('shoulderL').position.copy(shoulderL);
    this._jointNodes.get('shoulderR').position.copy(shoulderR);
    this._jointNodes.get('pelvis').position.copy(pelvis);
    this._jointNodes.get('com').position.copy(com);

    // Update kinematic lines
    this._setLinePoints(this.lineArmL, [wristL, elbowL, shoulderL]);
    this._setLinePoints(this.lineArmR, [wristR, elbowR, shoulderR]);
    this._setLinePoints(this.lineShoulderAxis, [shoulderL, shoulderR]);
    this._setLinePoints(this.lineSpineAxis, [midShoulder, pelvis]);

    // Vertical lean reference from left wrist
    const leanTop = new THREE.Vector3(wristL.x, shoulderL.y + 0.15, wristL.z);
    this._setLinePoints(this.lineLeanRef, [wristL, leanTop]);

    // CoM plumb line to floor (y = 0)
    const comFloor = new THREE.Vector3(com.x, 0.01, com.z);
    this._setLinePoints(this.lineComPlumb, [com, comFloor]);

    // Update force vectors
    const torqueScale = THREE.MathUtils.clamp(torqueNm / 240, 0.55, 1.45);
    this.grfL.position.copy(wristL);
    this.grfL.setLength(0.38 * torqueScale, 0.08, 0.045);
    this.grfR.position.copy(wristR);
    this.grfR.setLength(0.38 * torqueScale, 0.08, 0.045);

    this.gravityArrow.position.copy(com);
    this.gravityArrow.setLength(0.45 * torqueScale, 0.09, 0.05);

    // Torque arcs around glenohumeral joints
    const arcScale = THREE.MathUtils.clamp(0.75 + (leanDeg / 90) * 0.65, 0.75, 1.35);
    this.torqueArcL.position.copy(shoulderL);
    this.torqueArcL.scale.setScalar(arcScale);
    this.torqueArcR.position.copy(shoulderR);
    this.torqueArcR.scale.setScalar(arcScale);
  }

  setSkeletonLinesVisible(visible) {
    this.skeletonLinesGroup.visible = visible;
  }

  setForceVectorsVisible(visible) {
    this.forceVectorsGroup.visible = visible;
  }
}
