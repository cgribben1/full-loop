import { Environment, Lightformer, MeshTransmissionMaterial } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { CanvasTexture, ExtrudeGeometry, MirroredRepeatWrapping, Path, Shape, SRGBColorSpace, type Group } from 'three'

// What the glass 'sees' behind itself. It's only visible through the glass, never around it,
// so the page stays plain while the block bends soft rainbow light.
function makeBehind() {
  // crisp light and dark crescents: the glass bends them into liquid shapes, and the
  // chromatic aberration splits their edges into thin rainbows
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const x = c.getContext('2d')!
  const bg = x.createLinearGradient(0, 0, 512, 512)
  bg.addColorStop(0, '#ffffff')
  bg.addColorStop(1, '#f1f2f5')
  x.fillStyle = bg
  x.fillRect(0, 0, 512, 512)
  x.lineCap = 'round'
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number, w: number, col: string) => {
    x.beginPath()
    x.arc(cx, cy, r, a0, a1)
    x.strokeStyle = col
    x.lineWidth = w
    x.stroke()
  }
  arc(150, 380, 110, Math.PI * 1.05, Math.PI * 1.6, 30, '#9aa0aa')
  arc(380, 120, 150, Math.PI * 0.25, Math.PI * 0.6, 14, '#b9bdc5')
  arc(120, 110, 90, Math.PI * 0.6, Math.PI * 1.3, 18, '#ffffff')
  arc(260, 260, 200, Math.PI * 1.6, Math.PI * 2.1, 14, '#ffffff')
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = MirroredRepeatWrapping
  t.center.set(0.5, 0.5)
  return t
}
const BEHIND = makeBehind()

// A front-on glass tile with linked nodes cut through it.
// The light is all local Lightformers (no downloaded HDRs), coloured so the glass splits it into rainbows.
// The block never moves: only the light around it does.
// Three square nodes joined by short links, cut through the glass as one outline. Its walls are
// real glass edges, so light glints and bends along them, and the page shows through.
function linkedNodes() {
  const n = 0.18 // half a node
  const b = 0.045 // half the link thickness
  const x = 0.53 // node spacing
  const R = 0.07 // rounding on each node's outer corners
  // clockwise from the left node's top-left; 0 = sharp inner corner where a link meets a node
  const pts: [number, number, number][] = [
    [-x - n, n, R], [-x + n, n, R], [-x + n, b, 0], [-n, b, 0], [-n, n, R], [n, n, R], [n, b, 0], [x - n, b, 0], [x - n, n, R], [x + n, n, R],
    [x + n, -n, R], [x - n, -n, R], [x - n, -b, 0], [n, -b, 0], [n, -n, R], [-n, -n, R], [-n, -b, 0], [-x + n, -b, 0], [-x + n, -n, R], [-x - n, -n, R],
  ]
  const path = new Path()
  const toward = (p: number[], q: number[], d: number) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const t = Math.min(d, len / 2) / len
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  }
  pts.forEach((cur, i) => {
    const prev = pts[(i + pts.length - 1) % pts.length], next = pts[(i + 1) % pts.length]
    const r = cur[2]
    const a0 = r ? toward(cur, prev, r) : cur
    if (i === 0) path.moveTo(a0[0], a0[1])
    else path.lineTo(a0[0], a0[1])
    if (r) {
      const a1 = toward(cur, next, r)
      path.quadraticCurveTo(cur[0], cur[1], a1[0], a1[1])
    }
  })
  path.closePath()
  return path
}

// Like a keyboard key: rounded corners seen from the front, but a flat face with crisp edges.
// A flat (orthographic) camera looks dead-on, so the sides and the cut-out's inner walls are edge-on and never show.
function keyGeometry(side: number, depth: number, r: number) {
  const h = side / 2
  const sh = new Shape()
  sh.moveTo(-h + r, -h)
  sh.lineTo(h - r, -h)
  sh.quadraticCurveTo(h, -h, h, -h + r)
  sh.lineTo(h, h - r)
  sh.quadraticCurveTo(h, h, h - r, h)
  sh.lineTo(-h + r, h)
  sh.quadraticCurveTo(-h, h, -h, h - r)
  sh.lineTo(-h, -h + r)
  sh.quadraticCurveTo(-h, -h, -h + r, -h)
  sh.holes.push(linkedNodes())
  const g = new ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 32 })
  g.center()
  return g
}

function Block({ res }: { res: number }) {
  const geo = useMemo(() => keyGeometry(1.9, 0.95, 0.36), [])
  return (
    <group>
      <mesh geometry={geo}>
        <MeshTransmissionMaterial
          backside={false}
          backsideThickness={0.3}
          thickness={2}
          roughness={0}
          background={BEHIND}
          transmission={1}
          ior={1.45}
          chromaticAberration={0.8}
          anisotropicBlur={0}
          distortion={0.8}
          distortionScale={0.5}
          temporalDistortion={0.22}
          iridescence={1}
          iridescenceIOR={1.3}
          clearcoat={1}
          clearcoatRoughness={0}
          envMapIntensity={2.4}
          attenuationDistance={2.5}
          attenuationColor="#f4f5fb"
          color="#ffffff"
          samples={res > 256 ? 12 : 6}
          resolution={res}
        />
      </mesh>
    </group>
  )
}

// The lights slowly circle the block and the rainbow behind the glass drifts, so the
// highlights and colour fringes wander across a still object.
function Lights({ live }: { live: boolean }) {
  const rig = useRef<Group>(null)
  useFrame(() => {
    if (!live) return
    const t = performance.now() / 1000
    if (rig.current) {
      rig.current.rotation.z = t * 0.35
      rig.current.rotation.y = Math.sin(t * 0.4) * 0.9
      rig.current.rotation.x = Math.cos(t * 0.3) * 0.4
    }
    BEHIND.offset.set(Math.sin(t * 0.35) * 0.25, Math.cos(t * 0.3) * 0.25)
    BEHIND.rotation = t * 0.15
  })
  return (
    <Environment resolution={256} frames={live ? Infinity : 1}>
      <group ref={rig}>
        <Lightformer form="rect" intensity={14} position={[0, 3, 2]} scale={[6, 0.25, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={11} position={[1.5, 1.2, 2.5]} rotation-z={-0.6} scale={[3, 0.12, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={10} position={[-3, -1, 2]} rotation-z={0.8} scale={[4, 0.18, 1]} color="#ffffff" />
        <Lightformer form="ring" intensity={8} position={[2.5, -2, 2]} scale={1.2} color="#ffffff" />
        <Lightformer form="rect" intensity={9} position={[-1.2, 2, 2.6]} rotation-z={1.2} scale={[2.5, 0.1, 1]} color="#ffffff" />
        <Lightformer form="circle" intensity={10} position={[1.8, 2.2, 2.4]} scale={0.35} color="#ffffff" />
        <Lightformer form="rect" intensity={4} position={[-4, 1, 1]} rotation-y={Math.PI / 2} scale={[4, 0.8, 1]} color="#5ab8ff" />
        <Lightformer form="rect" intensity={4} position={[4, 0, 1]} rotation-y={-Math.PI / 2} scale={[4, 0.8, 1]} color="#ff7fc0" />
        <Lightformer form="rect" intensity={3} position={[0, -3.5, 1]} rotation-x={-Math.PI / 2} scale={[4, 0.8, 1]} color="#a98bff" />
        <Lightformer form="ring" intensity={3} position={[-2.5, 2.5, 1.5]} scale={0.9} color="#ffd36b" />
      </group>
      <Lightformer form="rect" intensity={1.6} position={[0, 0, -5]} scale={[10, 10, 1]} color="#ffffff" />
      <Lightformer form="rect" intensity={1.2} position={[0, 0, 6]} rotation-y={Math.PI} scale={[10, 10, 1]} color="#ffffff" />
    </Environment>
  )
}

export default function GlassLogo3D({ size = 120, spin = true }: { size?: number; spin?: boolean }) {
  return (
    <div className="glass-3d" style={{ width: size, height: size }}>
      <Canvas
        dpr={[1, 2]}
        orthographic
        camera={{ position: [0, 0, 10], zoom: (size * 0.78) / 1.9 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={1} />
        <Lights live={spin} />
        <Block res={size > 60 ? 512 : 128} />
      </Canvas>
    </div>
  )
}
