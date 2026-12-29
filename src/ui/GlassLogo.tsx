import { lazy, Suspense } from 'react'

// The 3D libraries load on their own, after the page, so the game starts just as fast.
const GlassLogo3D = lazy(() => import('./GlassLogo3D'))

export function GlassLogo({ size = 120, spin = true }: { size?: number; spin?: boolean }) {
  return (
    <Suspense fallback={<div className="glass-3d" style={{ width: size, height: size }} />}>
      <GlassLogo3D size={size} spin={spin} />
    </Suspense>
  )
}
