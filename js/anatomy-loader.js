import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const COLOR_MUTED = new THREE.Color('#3a4250');
const COLOR_AMBER = new THREE.Color('#F5B841');
const COLOR_CRIMSON = new THREE.Color('#FF2A4B');
const COLOR_BONE = new THREE.Color('#cbd5e1');
const COLOR_BONE_DARK = new THREE.Color('#94a3b8');
const COLOR_TENDON = new THREE.Color('#F5B841');
const COLOR_CAPSULE = new THREE.Color('#00E5FF');

/**
 * Loads anatomical layers via GLTFLoader + MeshoptDecoder when assetsMode === 'glb',
 * or builds a clean articulated procedural anatomical proxy using identical meshName keys.
 */
export class AnatomyLoader {
  constructor() {
    this.loader = new GLTFLoader();
    if (MeshoptDecoder) {
      this.loader.setMeshoptDecoder(MeshoptDecoder);
    }

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'AnatomyRoot';

    this.apparatusGroup = new THREE.Group();
    this.apparatusGroup.name = 'Apparatus';
    this.rootGroup.add(this.apparatusGroup);

    /** @type {Map<string, THREE.Mesh[]>} */
    this.meshMap = new Map();
    /** @type {Map<string, THREE.Mesh[]>} */
    this.layerMeshes = new Map([
      ['L0_skeleton', []],
      ['L1_joints', []],
      ['L2_deep', []],
      ['L3_superficial', []]
    ]);

    this.mixers = [];
    this.rig = null;
    this.isProcedural = true;
    this.selectedMeshName = null;
    this.hoveredMeshName = null;
    this._currentActivation = {};
  }

  async loadAll(manifest) {
    const forceGlb = new URLSearchParams(window.location.search).get('glb') === '1';
    const useGlb = manifest.assetsMode === 'glb' || forceGlb;

    if (useGlb) {
      let loadedAny = false;
      for (const [layerId, cfg] of Object.entries(manifest.layers)) {
        try {
          const gltf = await this.loader.loadAsync(cfg.modelUrl);
          gltf.scene.name = layerId;
          this.rootGroup.add(gltf.scene);
          gltf.scene.traverse((child) => {
            if (child.isMesh) {
              const meshName = child.name || layerId;
              this._registerMesh(child, meshName, layerId);
            }
          });
          if (gltf.animations && gltf.animations.length > 0) {
            const mixer = new THREE.AnimationMixer(gltf.scene);
            const action = mixer.clipAction(gltf.animations[0]);
            action.play();
            this.mixers.push({ mixer, duration: gltf.animations[0].duration });
          }
          loadedAny = true;
        } catch (err) {
          console.warn(`[AnatomyLoader] Could not load ${cfg.modelUrl}, falling back to procedural proxy.`, err);
        }
      }
      if (loadedAny) {
        this.isProcedural = false;
        this._buildApparatus();
        return this.rootGroup;
      }
    }

    this.isProcedural = true;
    this._buildApparatus();
    this._buildProceduralRig();
    return this.rootGroup;
  }

  _registerMesh(mesh, meshName, layerId) {
    if (mesh.material) {
      mesh.material = mesh.material.clone();
      mesh.material.transparent = true;
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.meshName = meshName;
    mesh.userData.layerId = layerId;
    mesh.userData.baseColor = mesh.material.color ? mesh.material.color.clone() : new THREE.Color('#ffffff');

    if (!this.meshMap.has(meshName)) {
      this.meshMap.set(meshName, []);
    }
    this.meshMap.get(meshName).push(mesh);

    if (!this.layerMeshes.has(layerId)) {
      this.layerMeshes.set(layerId, []);
    }
    this.layerMeshes.get(layerId).push(mesh);
  }

  _makeMat(color, opts = {}) {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.55,
      metalness: opts.metalness ?? 0.12,
      emissive: new THREE.Color(opts.emissive ?? '#000000'),
      emissiveIntensity: opts.emissiveIntensity ?? 0.0,
      transparent: true,
      opacity: opts.opacity ?? 0.92
    });
  }

  _addPart(parent, geometry, material, meshName, layerId, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.name = meshName;
    parent.add(mesh);
    this._registerMesh(mesh, meshName, layerId);
    return mesh;
  }

  _buildApparatus() {
    // 1. Parallettes
    const paralletteGroup = new THREE.Group();
    paralletteGroup.name = 'Parallettes';
    const barMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.65 });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.75, metalness: 0.15 });

    [-0.24, 0.24].forEach((z) => {
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.52, 16), gripMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0.0, 0.18, z);
      paralletteGroup.add(topBar);

      [-0.2, 0.2].forEach((x) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.18, 12), barMat);
        leg.position.set(x, 0.09, z);
        paralletteGroup.add(leg);

        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.14), barMat);
        foot.position.set(x, 0.009, z);
        paralletteGroup.add(foot);
      });
    });

    // 2. Incline Bench (for Zanetti Press)
    const benchGroup = new THREE.Group();
    benchGroup.name = 'InclineBench';
    const padMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.7, metalness: 0.1 });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.7 });

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, 0.34), padMat);
    backrest.position.set(-0.08, 0.62, 0);
    backrest.rotation.z = 0.52;
    benchGroup.add(backrest);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.34), padMat);
    seat.position.set(-0.56, 0.38, 0);
    benchGroup.add(seat);

    const postFront = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.06), frameMat);
    postFront.position.set(0.18, 0.36, 0);
    benchGroup.add(postFront);

    const postRear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.38, 0.06), frameMat);
    postRear.position.set(-0.55, 0.19, 0);
    benchGroup.add(postRear);

    const baseBeam = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.42), frameMat);
    baseBeam.position.set(-0.18, 0.02, 0);
    benchGroup.add(baseBeam);

    benchGroup.visible = false;

    this.apparatusGroup.add(paralletteGroup);
    this.apparatusGroup.add(benchGroup);
    this.apparatus = { paralletteGroup, benchGroup };
  }

  _buildProceduralRig() {
    // Articulated rig anchored at hands/wrists (y = 0.18 on parallettes)
    const athleteRoot = new THREE.Group();
    athleteRoot.name = 'AthleteRig';
    this.rootGroup.add(athleteRoot);

    const shoulderHub = new THREE.Group();
    shoulderHub.name = 'ShoulderHub';
    shoulderHub.position.set(0.32, 0.78, 0);
    athleteRoot.add(shoulderHub);

    const torsoGroup = new THREE.Group();
    torsoGroup.name = 'TorsoGroup';
    shoulderHub.add(torsoGroup);

    // --- L0_SKELETON: Spine, Ribcage, Clavicles, Scapulae, Head, Pelvis ---
    const boneMat = this._makeMat(COLOR_BONE, { roughness: 0.48, metalness: 0.08 });
    const boneDarkMat = this._makeMat(COLOR_BONE_DARK, { roughness: 0.55, metalness: 0.1 });

    // Cranium & Neck
    this._addPart(torsoGroup, new THREE.SphereGeometry(0.105, 18, 16), boneDarkMat, 'Spine', 'L0_skeleton', [0.22, 0.03, 0], [0, 0, 0], [1.1, 0.95, 0.9]);
    this._addPart(torsoGroup, new THREE.CylinderGeometry(0.032, 0.038, 0.12, 12), boneMat, 'Spine', 'L0_skeleton', [0.10, 0.02, 0], [0, 0, Math.PI / 2]);

    // Segmented Thoracic & Lumbar Spine
    for (let i = 0; i < 9; i++) {
      const x = 0.02 - i * 0.068;
      const archY = Math.sin((i / 8) * Math.PI) * 0.035;
      this._addPart(torsoGroup, new THREE.CylinderGeometry(0.028, 0.031, 0.052, 12), boneMat, 'Spine', 'L0_skeleton', [x, archY, 0], [0, 0, Math.PI / 2]);
    }

    // Ribcage proxy (subtle thoracic cage)
    this._addPart(torsoGroup, new THREE.CapsuleGeometry(0.115, 0.18, 8, 16), boneDarkMat, 'Spine', 'L0_skeleton', [-0.14, -0.02, 0], [0, 0, Math.PI / 2], [0.85, 1.0, 1.15]);

    // Pelvis (PPT)
    this._addPart(torsoGroup, new THREE.BoxGeometry(0.16, 0.12, 0.28), boneMat, 'Pelvis', 'L0_skeleton', [-0.62, -0.01, 0], [0, 0, -0.15]);

    // Bilateral Clavicles & Scapulae
    [-1, 1].forEach((side) => {
      const z = side * 0.17;
      this._addPart(torsoGroup, new THREE.CylinderGeometry(0.014, 0.014, 0.19, 10), boneMat, 'Clavicle', 'L0_skeleton', [0.04, -0.02, side * 0.095], [Math.PI / 2, 0, side * 0.18]);
      this._addPart(torsoGroup, new THREE.BoxGeometry(0.14, 0.025, 0.11), boneMat, 'Scapula', 'L0_skeleton', [-0.07, 0.08, side * 0.11], [0, 0, 0.12]);

      // L1_joints: Glenohumeral Capsule
      this._addPart(
        torsoGroup,
        new THREE.SphereGeometry(0.062, 16, 14),
        this._makeMat(COLOR_CAPSULE, { emissive: '#00E5FF', emissiveIntensity: 0.35, opacity: 0.55 }),
        'Glenohumeral_capsule',
        'L1_joints',
        [0.0, -0.02, z]
      );

      // L2_deep: Serratus Anterior (rib-to-scapula strips)
      this._addPart(
        torsoGroup,
        new THREE.CapsuleGeometry(0.038, 0.15, 8, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.85 }),
        'Serratus_anterior',
        'L2_deep',
        [-0.14, -0.03, side * 0.145],
        [0, 0, Math.PI / 2 + 0.15]
      );

      // L2_deep: Erector Spinae
      this._addPart(
        torsoGroup,
        new THREE.CapsuleGeometry(0.032, 0.34, 8, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.85 }),
        'Erector_spinae',
        'L2_deep',
        [-0.36, 0.06, side * 0.055],
        [0, 0, Math.PI / 2]
      );

      // L2_deep: Gluteus Maximus
      this._addPart(
        torsoGroup,
        new THREE.SphereGeometry(0.088, 14, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.88 }),
        'Gluteus_maximus',
        'L2_deep',
        [-0.64, 0.05, side * 0.085],
        [0, 0, 0],
        [1.15, 0.85, 0.9]
      );

      // L3_superficial: Deltoideus Anterior
      this._addPart(
        torsoGroup,
        new THREE.SphereGeometry(0.078, 16, 14),
        this._makeMat(COLOR_MUTED, { opacity: 0.92 }),
        'Deltoideus_anterior',
        'L3_superficial',
        [0.035, -0.03, side * 0.195],
        [0, 0, 0],
        [1.1, 1.0, 0.85]
      );

      // L3_superficial: Pectoralis Major
      this._addPart(
        torsoGroup,
        new THREE.SphereGeometry(0.082, 16, 14),
        this._makeMat(COLOR_MUTED, { opacity: 0.88 }),
        'Pectoralis_major',
        'L3_superficial',
        [-0.04, -0.10, side * 0.095],
        [0, 0, 0],
        [1.25, 0.55, 1.15]
      );

      // L3_superficial: Latissimus Dorsi
      this._addPart(
        torsoGroup,
        new THREE.CapsuleGeometry(0.048, 0.24, 8, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.88 }),
        'Latissimus_dorsi',
        'L3_superficial',
        [-0.24, 0.045, side * 0.13],
        [0, 0, Math.PI / 2 - 0.12],
        [1.0, 1.0, 0.75]
      );
    });

    // L2_deep: Rectus Abdominis (midline ventral core)
    this._addPart(
      torsoGroup,
      new THREE.CapsuleGeometry(0.068, 0.28, 8, 14),
      this._makeMat(COLOR_MUTED, { opacity: 0.86 }),
      'Rectus_abdominis',
      'L2_deep',
      [-0.38, -0.085, 0],
      [0, 0, Math.PI / 2],
      [0.65, 1.0, 1.25]
    );

    // --- ARMS (Left & Right) ---
    const arms = [];
    const dumbbells = [];
    [-1, 1].forEach((side) => {
      const armGroup = new THREE.Group();
      armGroup.position.set(0.0, -0.02, side * 0.21);
      shoulderHub.add(armGroup);

      // Humerus
      this._addPart(armGroup, new THREE.CylinderGeometry(0.024, 0.022, 0.30, 12), boneMat, 'Humerus', 'L0_skeleton', [0, -0.15, 0]);
      // Radius & Ulna
      this._addPart(armGroup, new THREE.CylinderGeometry(0.02, 0.017, 0.28, 12), boneMat, 'Radius_Ulna', 'L0_skeleton', [0, -0.44, 0]);
      // Carpals / Hand
      this._addPart(armGroup, new THREE.BoxGeometry(0.07, 0.045, 0.065), boneMat, 'Carpals', 'L0_skeleton', [0, -0.60, 0]);

      // L1_joints: Distal Biceps Tendon + Elbow Lockout Ring
      this._addPart(
        armGroup,
        new THREE.CylinderGeometry(0.012, 0.012, 0.11, 10),
        this._makeMat(COLOR_TENDON, { emissive: '#F5B841', emissiveIntensity: 0.5, opacity: 0.95 }),
        'Distal_biceps_tendon',
        'L1_joints',
        [0.024, -0.29, 0]
      );
      this._addPart(
        armGroup,
        new THREE.TorusGeometry(0.042, 0.008, 10, 24),
        this._makeMat(COLOR_TENDON, { emissive: '#F5B841', emissiveIntensity: 0.55, opacity: 0.9 }),
        'Distal_biceps_tendon',
        'L1_joints',
        [0, -0.30, 0],
        [Math.PI / 2, 0, 0]
      );

      // L1_joints: Wrist Retinaculum
      this._addPart(
        armGroup,
        new THREE.TorusGeometry(0.034, 0.008, 10, 20),
        this._makeMat(COLOR_CAPSULE, { emissive: '#00E5FF', emissiveIntensity: 0.45, opacity: 0.85 }),
        'Wrist_retinacula',
        'L1_joints',
        [0, -0.57, 0],
        [Math.PI / 2, 0, 0]
      );

      // L3_superficial: Biceps Brachii (anterior humerus)
      this._addPart(
        armGroup,
        new THREE.CapsuleGeometry(0.036, 0.15, 8, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.92 }),
        'Biceps_brachii',
        'L3_superficial',
        [0.028, -0.15, 0]
      );

      // L3_superficial: Triceps Brachii (posterior humerus)
      this._addPart(
        armGroup,
        new THREE.CapsuleGeometry(0.036, 0.16, 8, 12),
        this._makeMat(COLOR_MUTED, { opacity: 0.88 }),
        'Triceps_brachii',
        'L3_superficial',
        [-0.028, -0.15, 0]
      );

      // Dumbbell (visible only in Zanetti Press mode)
      const db = new THREE.Group();
      db.position.set(0, -0.61, 0);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 10), new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 }));
      handle.rotation.x = Math.PI / 2;
      db.add(handle);
      [-0.075, 0.075].forEach((dz) => {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.032, 16), new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 }));
        plate.rotation.x = Math.PI / 2;
        plate.position.z = dz;
        db.add(plate);
      });
      db.visible = false;
      armGroup.add(db);
      dumbbells.push(db);

      arms.push({ side, armGroup });
    });

    // --- LEGS (Left & Right Hip -> Knee -> Foot) ---
    const legs = [];
    [-1, 1].forEach((side) => {
      const hipJoint = new THREE.Group();
      hipJoint.position.set(-0.66, -0.02, side * 0.105);
      torsoGroup.add(hipJoint);

      // Femur
      this._addPart(hipJoint, new THREE.CylinderGeometry(0.036, 0.028, 0.42, 12), boneMat, 'Pelvis', 'L0_skeleton', [-0.21, 0, 0], [0, 0, Math.PI / 2]);

      const kneeJoint = new THREE.Group();
      kneeJoint.position.set(-0.42, 0, 0);
      hipJoint.add(kneeJoint);

      // Tibia / Fibula
      this._addPart(kneeJoint, new THREE.CylinderGeometry(0.026, 0.02, 0.40, 12), boneDarkMat, 'Pelvis', 'L0_skeleton', [-0.20, 0, 0], [0, 0, Math.PI / 2]);
      // Foot
      this._addPart(kneeJoint, new THREE.BoxGeometry(0.13, 0.04, 0.065), boneDarkMat, 'Pelvis', 'L0_skeleton', [-0.43, -0.02, 0], [0, 0, 0.35]);

      legs.push({ side, hipJoint, kneeJoint });
    });

    this.rig = {
      athleteRoot,
      shoulderHub,
      torsoGroup,
      arms,
      legs,
      dumbbells
    };
  }

  /**
   * Apply interpolated pose state to the procedural rig (or AnimationMixer).
   * Returns key world-space landmarks for biomechanical force vectors.
   */
  updatePose(poseState) {
    if (!this.isProcedural && this.mixers.length > 0) {
      const t = poseState.clipTime ?? 1.0;
      for (const m of this.mixers) {
        m.mixer.setTime(t * m.duration);
      }
      return {
        shoulderPos: new THREE.Vector3(0.32, 0.78, 0),
        comPos: new THREE.Vector3(poseState.comOffsetX ?? 0.3, 0.78, 0),
        leftHandPos: new THREE.Vector3(0, 0.18, 0.24),
        rightHandPos: new THREE.Vector3(0, 0.18, -0.24),
        isZanetti: Boolean(poseState.isZanetti)
      };
    }

    if (!this.rig) return null;

    const isZanetti = Boolean(poseState.isZanetti);
    const armLen = 0.60;
    const lean = poseState.armLeanRad ?? 0.72;

    if (this.apparatus) {
      this.apparatus.paralletteGroup.visible = !isZanetti;
      this.apparatus.benchGroup.visible = isZanetti;
    }

    this.rig.dumbbells.forEach((db) => {
      db.visible = isZanetti;
    });

    if (isZanetti) {
      // Athlete supine on 30° incline bench, straight arms pressing forward/upward
      this.rig.shoulderHub.position.set(0.18, 0.86, 0);
      this.rig.torsoGroup.rotation.set(0, 0, 0.52);
      this.rig.arms.forEach(({ armGroup }) => {
        armGroup.rotation.set(0, 0, Math.PI / 2 - 0.12);
      });
      this.rig.legs.forEach(({ side, hipJoint, kneeJoint }) => {
        hipJoint.rotation.set(0, side * 0.14, 0.55);
        kneeJoint.rotation.set(0, 0, -1.25);
      });

      return {
        shoulderPos: new THREE.Vector3(0.18, 0.86, 0),
        comPos: new THREE.Vector3(0.75, 0.90, 0),
        leftHandPos: new THREE.Vector3(0.76, 0.92, 0.21),
        rightHandPos: new THREE.Vector3(0.76, 0.92, -0.21),
        isZanetti: true
      };
    }

    // Planche progressions on parallettes: hands anchored at x = 0, y = 0.18
    const shoulderX = Math.sin(lean) * armLen;
    const shoulderY = 0.18 + Math.cos(lean) * armLen;

    this.rig.shoulderHub.position.set(shoulderX, shoulderY, 0);
    this.rig.torsoGroup.rotation.set(0, 0, poseState.torsoPitchRad ?? 0);

    this.rig.arms.forEach(({ armGroup }) => {
      // Arm tilts backward from shoulder down to wrist at (0, 0.18)
      armGroup.rotation.set(0, 0, -lean);
    });

    const hipFlex = poseState.hipFlexRad ?? 0;
    const kneeFlex = poseState.kneeFlexRad ?? 0;
    const straddle = poseState.straddleRad ?? 0.06;

    this.rig.legs.forEach(({ side, hipJoint, kneeJoint }) => {
      hipJoint.rotation.set(0, side * straddle, -hipFlex);
      kneeJoint.rotation.set(0, 0, kneeFlex);
    });

    return {
      shoulderPos: new THREE.Vector3(shoulderX, shoulderY, 0),
      comPos: new THREE.Vector3(poseState.comOffsetX ?? shoulderX * 0.72, shoulderY, 0),
      leftHandPos: new THREE.Vector3(0, 0.18, 0.21),
      rightHandPos: new THREE.Vector3(0, 0.18, -0.21),
      isZanetti: false
    };
  }

  /**
   * Procedural muscle activation highlighting:
   * activation 0.0 -> 0.5 interpolates #3a4250 -> #F5B841
   * activation 0.5 -> 1.0 interpolates #F5B841 -> #FF2A4B
   */
  applyActivation(activationMap = {}) {
    this._currentActivation = activationMap;
    const tmpColor = new THREE.Color();

    for (const [meshName, meshes] of this.meshMap.entries()) {
      const act = activationMap[meshName];
      if (typeof act !== 'number') continue;

      const clamped = Math.max(0, Math.min(1, act));
      if (clamped < 0.5) {
        tmpColor.lerpColors(COLOR_MUTED, COLOR_AMBER, clamped * 2);
      } else {
        tmpColor.lerpColors(COLOR_AMBER, COLOR_CRIMSON, (clamped - 0.5) * 2);
      }

      const isSelected = this.selectedMeshName === meshName;
      const isHovered = this.hoveredMeshName === meshName;

      for (const mesh of meshes) {
        if (!mesh.material || !mesh.material.color) continue;
        mesh.material.color.copy(tmpColor);
        if (mesh.material.emissive) {
          mesh.material.emissive.copy(tmpColor);
          let intensity = clamped * 0.55;
          if (isSelected) intensity += 0.45;
          else if (isHovered) intensity += 0.25;
          mesh.material.emissiveIntensity = intensity;
        }
      }
    }
  }

  setHighlight(selectedName, hoveredName) {
    this.selectedMeshName = selectedName;
    this.hoveredMeshName = hoveredName;
    this.applyActivation(this._currentActivation);

    // Also highlight non-muscle meshes (L0/L1) if selected/hovered
    for (const [meshName, meshes] of this.meshMap.entries()) {
      if (typeof this._currentActivation[meshName] === 'number') continue;
      const isSelected = selectedName === meshName;
      const isHovered = hoveredName === meshName;
      for (const mesh of meshes) {
        if (!mesh.material || !mesh.material.emissive) continue;
        if (!mesh.userData._baseSaved) {
          mesh.userData.baseEmissive = mesh.material.emissive.clone();
          mesh.userData.baseEmissiveIntensity = mesh.material.emissiveIntensity ?? 0;
          mesh.userData._baseSaved = true;
        }
        if (isSelected) {
          mesh.material.emissive.set('#00E5FF');
          mesh.material.emissiveIntensity = 0.65;
        } else if (isHovered) {
          mesh.material.emissive.set('#00E5FF');
          mesh.material.emissiveIntensity = 0.3;
        } else {
          mesh.material.emissive.copy(mesh.userData.baseEmissive);
          mesh.material.emissiveIntensity = mesh.userData.baseEmissiveIntensity;
        }
      }
    }
  }

  setLayerOpacity(layerId, opacity) {
    const meshes = this.layerMeshes.get(layerId);
    if (!meshes) return;
    const visible = opacity > 0.015;
    for (const mesh of meshes) {
      mesh.visible = visible;
      if (mesh.material) {
        mesh.material.opacity = opacity;
        mesh.material.depthWrite = opacity > 0.75;
      }
    }
  }

  getPickableMeshes() {
    const pickable = [];
    for (const meshes of this.meshMap.values()) {
      for (const m of meshes) {
        if (m.visible) pickable.push(m);
      }
    }
    return pickable;
  }
}
