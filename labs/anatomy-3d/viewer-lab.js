import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AnatomyLoader } from '../../js/anatomy-loader.js';
import { BiomechVectors3D } from './biomech-vectors.js';

const TISSUE_COLORS = {
  L0_skeleton: '#cbd5e1',
  L1_joints: '#F5B841',
  L2_deep: '#0ea5e9',
  L3_superficial: '#be4b5c'
};

export class AnatomyLabViewer {
  constructor(container, onInspect) {
    this.container = container;
    this.onInspect = onInspect;
    this.manifest = null;
    this.currentProgressionId = 'full_planche';
    this.renderMode = 'heatmap'; // 'tissue' | 'heatmap' | 'xray_lines'
    this.isolatedGroup = null;   // meshName or null
    this.tensionScale = 1.0;

    this.layerTargetOpacity = {
      L0_skeleton: 1.0,
      L1_joints: 0.95,
      L2_deep: 0.85,
      L3_superficial: 0.88
    };
    this.layerCurrentOpacity = { ...this.layerTargetOpacity };

    this._initScene();
    this._initEvents();
  }

  _initScene() {
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 420;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.05, 50);
    this.camera.position.set(1.85, 1.25, 2.25);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.58, 0);
    this.controls.minDistance = 0.9;
    this.controls.maxDistance = 6.0;

    // Studio scientific lighting
    const hemi = new THREE.HemisphereLight('#e2e8f0', '#09121D', 0.95);
    const key = new THREE.DirectionalLight('#ffffff', 1.35);
    key.position.set(2.5, 4.0, 2.5);
    const rim = new THREE.DirectionalLight('#00E5FF', 0.75);
    rim.position.set(-2.5, 2.0, -2.5);
    this.scene.add(hemi, key, rim);

    // Subtle floor grid
    const grid = new THREE.GridHelper(3.2, 16, '#1E354D', '#0F1E2E');
    grid.position.y = 0.002;
    this.scene.add(grid);

    this.loader = new AnatomyLoader();
    this.scene.add(this.loader.rootGroup);

    this.vectors = new BiomechVectors3D();
    this.scene.add(this.vectors.root);

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hoveredName = null;
    this.selectedName = null;

    this.targetCamPos = this.camera.position.clone();
    this.targetControlsCenter = this.controls.target.clone();
    this._lerpingCamera = false;

    this._resizeObserver = new ResizeObserver(() => this._onResize());
    this._resizeObserver.observe(this.container);
  }

  _onResize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _initEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', () => {
      this._lerpingCamera = false;
    });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const hit = this._pick(e);
      if (hit !== this.hoveredName) {
        this.hoveredName = hit;
        dom.style.cursor = hit ? 'pointer' : 'grab';
        this.loader.setHighlight(this.selectedName, this.hoveredName);
      }
    });

    dom.addEventListener('click', (e) => {
      const hit = this._pick(e);
      this.selectedName = hit;
      this.loader.setHighlight(this.selectedName, this.hoveredName);
      if (this.onInspect) {
        this.onInspect(this._buildInspectPayload(hit));
      }
    });
  }

  _pick(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.loader.getPickableMeshes(), false);
    if (!hits.length) return null;
    return hits[0].object.userData.meshName || null;
  }

  _buildInspectPayload(meshName) {
    if (!meshName || !this.manifest) return null;
    const prog = this.manifest.progressions[this.currentProgressionId];
    const meta = this.manifest.meshCatalog?.[meshName] || {};
    const act = prog?.muscleActivation?.[meshName];
    return {
      meshName,
      label: meta.label || meshName.replaceAll('_', ' '),
      role: meta.role || 'Estrutura anatômica',
      layer: meta.layer || 'L0_skeleton',
      activation: typeof act === 'number' ? Math.round(Math.min(1, act * this.tensionScale) * 100) : null
    };
  }

  async init(manifestUrl = '../../data/planche-manifest.json') {
    const res = await fetch(manifestUrl);
    this.manifest = await res.json();
    await this.loader.loadAll(this.manifest);
    this.setProgression(this.currentProgressionId);
    this._startLoop();
  }

  setProgression(progressionId) {
    if (!this.manifest?.progressions?.[progressionId]) return;
    this.currentProgressionId = progressionId;
    const prog = this.manifest.progressions[progressionId];

    if (this.loader.applyPose) {
      this.loader.applyPose(prog);
    }

    if (prog.camera) {
      this.targetCamPos.set(...prog.camera.position);
      this.targetControlsCenter.set(...prog.camera.target);
      this._lerpingCamera = true;
    }

    this._applyVisualMode();
    const torque = Math.round(240 * (prog.torqueFactor || 1) * this.tensionScale);
    this.vectors.updateFromAnatomy(this.loader, torque, prog.leanAngleDeg || 52);
  }

  setRenderMode(mode) {
    this.renderMode = mode;
    if (mode === 'xray_lines') {
      this.layerTargetOpacity = { L0_skeleton: 1.0, L1_joints: 0.95, L2_deep: 0.14, L3_superficial: 0.12 };
      this.vectors.setSkeletonLinesVisible(true);
      this.vectors.setForceVectorsVisible(true);
    } else if (mode === 'tissue') {
      this.layerTargetOpacity = { L0_skeleton: 1.0, L1_joints: 0.95, L2_deep: 0.92, L3_superficial: 0.9 };
    } else {
      this.layerTargetOpacity = { L0_skeleton: 0.95, L1_joints: 0.92, L2_deep: 0.88, L3_superficial: 0.92 };
    }
    this._applyVisualMode();
  }

  setLayerVisible(layerId, visible) {
    this.layerTargetOpacity[layerId] = visible ? 0.95 : 0.0;
  }

  setSkeletonLinesVisible(visible) {
    this.vectors.setSkeletonLinesVisible(visible);
  }

  setForceVectorsVisible(visible) {
    this.vectors.setForceVectorsVisible(visible);
  }

  setTensionScale(scale) {
    this.tensionScale = scale;
    this._applyVisualMode();
    const prog = this.manifest?.progressions?.[this.currentProgressionId];
    if (prog) {
      const torque = Math.round(240 * (prog.torqueFactor || 1) * this.tensionScale);
      this.vectors.updateFromAnatomy(this.loader, torque, prog.leanAngleDeg || 52);
    }
  }

  isolateMuscleGroup(meshName) {
    this.isolatedGroup = meshName || null;
    this.selectedName = this.isolatedGroup;
    this._applyVisualMode();
    if (this.onInspect) {
      this.onInspect(this._buildInspectPayload(this.isolatedGroup));
    }
  }

  _applyVisualMode() {
    const prog = this.manifest?.progressions?.[this.currentProgressionId];
    if (!prog) return;

    const scaledActivation = {};
    for (const [k, v] of Object.entries(prog.muscleActivation || {})) {
      scaledActivation[k] = Math.min(1, v * this.tensionScale);
    }

    if (this.renderMode === 'heatmap') {
      this.loader.applyActivation(scaledActivation);
    } else {
      // Tissue contrast mode: distinct anatomical tissue colors (bone vs tendon vs deep vs superficial)
      for (const [layerId, meshes] of this.loader.layerMeshes.entries()) {
        const hex = TISSUE_COLORS[layerId] || '#94a3b8';
        for (const m of meshes) {
          if (!m.material?.color) continue;
          m.material.color.set(hex);
          if (m.material.emissive) {
            m.material.emissive.set(layerId === 'L1_joints' ? '#F5B841' : '#000000');
            m.material.emissiveIntensity = layerId === 'L1_joints' ? 0.35 : 0.05;
          }
        }
      }
    }

    // Apply muscle group isolation contrast
    if (this.isolatedGroup) {
      for (const [meshName, meshes] of this.loader.meshMap.entries()) {
        const isTarget = meshName === this.isolatedGroup;
        for (const m of meshes) {
          if (!m.material) continue;
          if (m.userData.layerId === 'L2_deep' || m.userData.layerId === 'L3_superficial') {
            m.material.opacity = isTarget ? 1.0 : 0.14;
            m.material.depthWrite = isTarget;
            if (isTarget && m.material.emissive) {
              m.material.emissive.set('#00E5FF');
              m.material.emissiveIntensity = 0.6;
            }
          }
        }
      }
    } else {
      this.loader.setHighlight(this.selectedName, this.hoveredName);
    }
  }

  _startLoop() {
    const tick = () => {
      requestAnimationFrame(tick);

      // Smooth layer opacity lerp (skip muscles if isolated)
      for (const layerId of Object.keys(this.layerTargetOpacity)) {
        if (this.isolatedGroup && (layerId === 'L2_deep' || layerId === 'L3_superficial')) continue;
        const cur = this.layerCurrentOpacity[layerId];
        const tgt = this.layerTargetOpacity[layerId];
        if (Math.abs(tgt - cur) > 0.004) {
          const next = THREE.MathUtils.lerp(cur, tgt, 0.18);
          this.layerCurrentOpacity[layerId] = next;
          this.loader.setLayerOpacity(layerId, next);
        }
      }

      if (this._lerpingCamera) {
        this.camera.position.lerp(this.targetCamPos, 0.12);
        this.controls.target.lerp(this.targetControlsCenter, 0.12);
        if (this.camera.position.distanceTo(this.targetCamPos) < 0.015) {
          this._lerpingCamera = false;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }
}
