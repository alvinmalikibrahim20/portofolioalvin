import * as THREE from 'three'

// Project the photograph onto a closed, subdivided shell. Its front surface has
// varying depth, so perspective and occlusion change as the object turns.
function buildPart(part, width, height, material) {
  const contour = part.outline.map(([x, y]) => new THREE.Vector2(x, y))
  const triangles = THREE.ShapeUtils.triangulateShape(contour, [])
  const positions = [],
    uvs = []
  const [cx, cy, cz] = part.pivot
  function vertex(v, z, inset = 0) {
    const taper = 1 - inset
    positions.push((v.x - cx) * taper, (cy - v.y) * taper, z - cz)
    uvs.push(v.x / width, 1 - v.y / height)
  }
  function front(a, b, c, level) {
    if (!level) {
      for (const v of [a, b, c]) vertex(v, part.depth(v.x, v.y))
      return
    }
    const ab = a.clone().lerp(b, 0.5),
      ac = a.clone().lerp(c, 0.5),
      bc = b.clone().lerp(c, 0.5)
    front(a, ab, ac, level - 1)
    front(ab, b, bc, level - 1)
    front(ac, bc, c, level - 1)
    front(ab, bc, ac, level - 1)
  }
  for (const [a, b, c] of triangles) front(contour[a], contour[b], contour[c], 2)
  const frontCount = positions.length / 3
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i],
      b = contour[(i + 1) % contour.length]
    for (const [v, inset] of [
      [a, 0],
      [b, 0],
      [b, 1],
      [a, 0],
      [b, 1],
      [a, 1],
    ]) {
      vertex(v, part.depth(v.x, v.y) - inset * part.thickness, inset * 0.035)
    }
  }
  for (const face of triangles) {
    for (const index of face) {
      const v = contour[index]
      vertex(v, part.depth(v.x, v.y) - part.thickness, 0.035)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.addGroup(0, frontCount, 0)
  geometry.addGroup(frontCount, positions.length / 3 - frontCount, 1)
  const edge = new THREE.MeshBasicMaterial({
    map: material.map,
    color: '#b8b8b8',
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, [material, edge])
  mesh.name = part.name
  return mesh
}

// The wheel hub is seen obliquely. Sample its photographed face in axle
// coordinates so the spokes turn inside the tyre as distance changes.
function wheelHub(part, width, height, material) {
  const center = new THREE.Vector2(1154, 569)
  const major = new THREE.Vector2(-19, 109)
  const minor = new THREE.Vector2(35, 6)
  const segments = 48
  const point = (angle) =>
    center.clone().addScaledVector(minor, Math.cos(angle)).addScaledVector(major, Math.sin(angle))
  const positions = [],
    uvs = [],
    indices = []
  for (let i = -1; i < segments; i++) {
    const v = i < 0 ? center : point((i * 2 * Math.PI) / segments)
    positions.push(v.x - part.pivot[0], part.pivot[1] - v.y, part.depth(v.x, v.y) - part.pivot[2] + 4)
    uvs.push(v.x / width, 1 - v.y / height)
    if (i >= 0) indices.push(0, i + 1, ((i + 1) % segments) + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const uv = new THREE.Float32BufferAttribute(uvs, 2)
  geometry.setAttribute('uv', uv)
  geometry.setIndex(indices)
  return {
    mesh: new THREE.Mesh(geometry, material),
    turn(distance) {
      for (let i = 0; i < segments; i++) {
        const angle = (i * 2 * Math.PI) / segments + distance / 110
        const c = Math.cos(angle),
          s = Math.sin(angle)
        uv.setXY(
          i + 1,
          (center.x + minor.x * c + major.x * s) / width,
          1 - (center.y + minor.y * c + major.y * s) / height,
        )
      }
      uv.needsUpdate = true
    },
  }
}

function contactShadow(width, height) {
  const map = document.createElement('canvas')
  map.width = map.height = 128
  const ctx = map.getContext('2d')
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, 'rgba(10,8,6,.72)')
  fade.addColorStop(0.55, 'rgba(10,8,6,.47)')
  fade.addColorStop(1, 'rgba(10,8,6,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(map),
      transparent: true,
      depthWrite: false,
    }),
  )
}

export function createModelView(canvas, context, rig, photo, plate) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  })
  const { width, height } = rig
  const texture = (image) => {
    const map = new THREE.Texture(image)
    map.colorSpace = THREE.SRGBColorSpace
    map.needsUpdate = true
    return map
  }
  const stage = new THREE.Scene()
  stage.background = texture(plate)
  const camera = new THREE.OrthographicCamera(0, width, height, 0, 1, 4500)
  camera.position.z = 2500
  const front = new THREE.MeshBasicMaterial({ map: texture(photo), side: THREE.DoubleSide })
  const meshes = rig.parts.map((part) => buildPart(part, width, height, front))
  stage.add(...meshes)
  const subject = rig.parts[0].name
  const wheel = subject === 'robot' ? wheelHub(rig.parts[0], width, height, front) : null
  if (wheel) meshes[0].add(wheel.mesh)
  const shadowSize = { car: [1110, 150, 816, 657], robot: [850, 213, 804, 708], phone: [254, 29, 1195, 911] }
  const shadowSpec = shadowSize[subject === 'display' ? 'phone' : subject]
  const shadow = shadowSpec && contactShadow(shadowSpec[0], shadowSpec[1])
  if (shadow) stage.add(shadow)
  // Small contact shadows follow the actual wheel contact points as the
  // vehicle turns, in addition to the broader shadow under its chassis.
  const contacts =
    subject === 'car'
      ? [
          [778, 705, 122, 21],
          [1223, 650, 91, 16],
          [422, 693, 93, 18],
        ]
      : subject === 'robot'
        ? [
            [1112, 718, 142, 24],
            [486, 600, 95, 19],
          ]
        : []
  const wheelShadows = contacts.map(([x, y, w, h]) => {
    const part = rig.parts[0]
    const point = new THREE.Vector3(x - part.pivot[0], part.pivot[1] - y, part.depth(x, y) - part.pivot[2])
    const mesh = contactShadow(w, h)
    stage.add(mesh)
    return { point, mesh }
  })
  const projected = new THREE.Vector3()
  let lastWidth = 0,
    lastHeight = 0
  const onLoss = () => canvas.classList.remove('ready')
  canvas.addEventListener('webglcontextlost', onLoss)
  return {
    draw(poses, cssWidth, cssHeight) {
      if (renderer.getContext().isContextLost()) return
      const ratio = Math.min(devicePixelRatio, 1.5, photo.naturalWidth / cssWidth)
      const w = Math.round(cssWidth * ratio),
        h = Math.round(cssHeight * ratio)
      if (w !== lastWidth || h !== lastHeight) {
        renderer.setSize(w, h, false)
        lastWidth = w
        lastHeight = h
      }
      for (let i = 0; i < meshes.length; i++) {
        const [dx, dy, dz, rx, ry, rz, scale] = poses[i]
        const [px, py, pz] = rig.parts[i].pivot
        meshes[i].position.set(px + dx, height - py - dy, pz + dz)
        meshes[i].rotation.set(-rx, ry, -rz)
        meshes[i].scale.setScalar(scale)
      }
      wheel?.turn(poses[0][0])
      if (shadow) {
        const [dx, dy] = poses[subject === 'display' ? 1 : 0]
        shadow.position.set(
          shadowSpec[2] + dx,
          height - shadowSpec[3] - (subject === 'display' ? 0 : dy),
          -150,
        )
      }
      for (const { point, mesh } of wheelShadows) {
        projected.copy(point)
        meshes[0].localToWorld(projected)
        mesh.position.set(projected.x, projected.y, -100)
      }
      renderer.render(stage, camera)
      canvas.classList.add('ready')
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLoss)
      for (const { mesh } of wheelShadows) {
        mesh.geometry.dispose()
        mesh.material.map.dispose()
        mesh.material.dispose()
      }
      wheel?.mesh.geometry.dispose()
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        mesh.material[1].dispose()
      }
      if (shadow) {
        shadow.geometry.dispose()
        shadow.material.map.dispose()
        shadow.material.dispose()
      }
      front.map.dispose()
      front.dispose()
      stage.background.dispose()
      renderer.dispose()
      canvas.classList.remove('ready')
    },
  }
}
