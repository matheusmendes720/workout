# Skills-Driven Discovery, Specs & Exploration Workflow

> **Alinhamento Canônico:** Projeto científico, não-comercial, focado em prototipagem rápida na web (Node.js + V8 / mobile-first) para estudos biomecânicos, análises assintóticas e colaboração aberta com especialistas.

---

## 1. Matriz de Domínios & Skills Instaladas (12 Skills)

| Domínio | Skills Disponíveis | Papel no Produto (Atlas Cinesiológico 3D) |
| :--- | :--- | :--- |
| **A. Anatomia & Biomecânica** | `medical-anatomy-tutor`<br>`biomechanics-movement-screen`<br>`lifting-biomechanics` | Definir marcos anatômicos exatos (FMA), linhas de força, braços de alavanca, tensão de estiramento vs. contração, e triagem de assimetrias (protração escapular, PPT, hiperextensão de cotovelo). |
| **B. Rigging & Pipeline 3D** | `blender-character-rigging`<br>`blender-web-pipeline`<br>`threejs-asset-pipeline` | Rigging de esqueleto + músculos em Blender (Rigify + ossos dedicados para escápula/pelve), weight painting sem colapso articular, exportação `.glb` e compressão `gltf-transform` (Meshopt/Draco/KTX2). |
| **C. Web 3D / V8 / Interação** | `threejs-loaders`<br>`threejs-animation`<br>`threejs-interaction`<br>`threejs-react-three-fiber` | Carregamento lazy de camadas `.glb`, blending/scrubbing de poses via `AnimationMixer`, raycasting preciso (desktop + toque mobile), shaders de contraste tecidual e mapa de calor sob tensão. |
| **D. Treinamento & Periodização** | `fitness-coach`<br>`gym-training-expert` | Conectar os dados biomecânicos (torque em N·m, sobrecarga tendínea, ângulo de lean) a prescrições baseadas em evidência (2025), progressões seguras e protocolos de blindagem articular. |

---

## 2. Brainstorming de Casos & Escopos de Prototipagem (`labs/`)

Em vez de concentrar tudo em uma única tela rígida, cada hipótese de visualização e análise pode ser prototipada em sua própria subpasta `labs/<caso>/`:

### Caso 1: `labs/anatomy-3d/` — Contraste de Tecidos, Mapa de Calor & Retas Esqueléticas *(Protótipo v1 já criado)*
- **Skills-chave:** `threejs-interaction`, `threejs-loaders`, `lifting-biomechanics`, `medical-anatomy-tutor`
- **Foco:**
  - Divisão visual clara entre osso (`L0`), tendão/cápsula (`L1`), estabilizadores profundos (`L2`) e agonistas superficiais (`L3`).
  - Mapa de calor sob tensão (interpolação dinâmica por carga/alavanca).
  - Pontos articulares + retas cinemáticas (alinhamento punho–cotovelo–ombro–pelve, eixo de *lean*, linha de prumo do CoM).

### Caso 2: `labs/asymptotic-torque/` — Análise Assintótica de Alavancas & Limite Tendíneo
- **Skills-chave:** `lifting-biomechanics`, `gym-training-expert`, `threejs-animation`
- **Foco:**
  - Scrubbing contínuo de `Tuck → Adv. Tuck → Straddle → Full Planche` (e `Zanetti Press`).
  - Curvas assintóticas mostrando o salto não-linear do torque glenoumeral e da tensão no tendão distal do bíceps conforme o braço de alavanca aumenta.
  - Comparação lado a lado de variações antropométricas (altura, peso, comprimento de fêmur/tronco).

### Caso 3: `labs/movement-screen/` — Triagem de Assimetrias & Compensações
- **Skills-chave:** `biomechanics-movement-screen`, `medical-anatomy-tutor`, `threejs-interaction`
- **Foco:**
  - Comparação interativa entre execução ótima (protração + depressão escapular + PPT) vs. compensações comuns (retração/winging escapular, anteversão pélvica / *banana back*, cotovelo flexionado).
  - Marcadores 3D destacando desvios angulares nas retas esqueléticas.

### Caso 4: `labs/glb-pipeline/` — Pipeline Real de Assets Anatômicos (Blender → Meshopt GLB)
- **Skills-chave:** `blender-character-rigging`, `blender-web-pipeline`, `threejs-asset-pipeline`, `threejs-loaders`
- **Foco:**
  - Script automatizado (`bpy` + `gltf-transform`) para extrair apenas os ~25 músculos e ossos relevantes de `open-anatomy-3d` / `Z-Anatomy`, aplicar rigging sem distorção articular e gerar `.glb` < 5 MB por camada para mobile V8.

---

## 3. Workflow Proativo de Exploração (Multi-Estágio)

Para explorar e validar cada novo caso sem desperdício de esforço, seguimos um pipeline em 4 fases:

```mermaid
flowchart LR
    P1["Fase 1: Discovery\n(Anatomy + Biomechanics Skills)\nValidar vetores, marcos FMA e equações"] --> P2["Fase 2: Asset & Rig Spec\n(Blender + Asset Pipeline Skills)\nDefinir malhas, ossos e orçamento MB"]
    P2 --> P3["Fase 3: Protótipo Web V8\n(Three.js Skills + Node server.mjs)\nSubpasta labs/<caso>/ mobile-first"]
    P3 --> P4["Fase 4: Revisão & Publicação\n(Especialistas + GitHub Pages)\nCompartilhar link e iterar"]
```

### Checklist de Qualidade para Todo Protótipo em `labs/`
1. **Roda em Node.js + qualquer navegador V8** (`node server.mjs` e estático no GitHub Pages).
2. **Mobile-first real:** `touch-action: none` no canvas, controles legíveis em 375px, `devicePixelRatio` limitado a `<= 2`.
3. **Separação de dados e render:** Toda equação, ativação muscular e lista de malhas vem de JSON declarativo (`data/*.json`).
4. **Rastreabilidade científica:** Referências claras de anatomia (FMA) e biomecânica (braço de momento, linha de força, ângulo articular).
