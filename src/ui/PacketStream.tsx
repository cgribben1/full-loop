import { useEffect, useRef } from 'react'

// Packets arrive at random (a Poisson process) along an SVG path, at `rate` packets a second, each taking `dur` seconds.
// Drawn straight into the DOM each frame so a busy canvas doesn't re-render React 60 times a second.
type Props = { path: string; rate: number; dur: number; reverse?: boolean; colour: string; reply?: boolean }

const NS = 'http://www.w3.org/2000/svg'

export function PacketStream({ path, rate, dur, reverse, colour, reply }: Props) {
  const guide = useRef<SVGPathElement>(null)
  const group = useRef<SVGGElement>(null)
  const live = useRef({ rate, dur, colour })
  live.current = { rate, dur, colour }

  useEffect(() => {
    const g = group.current
    const p = guide.current
    if (!g || !p) return
    let packets: { el: SVGCircleElement; born: number; speed: number }[] = []
    // next arrival time: gaps between random arrivals are exponentially distributed
    const gap = () => (-Math.log(1 - Math.random()) / Math.max(0.01, live.current.rate)) * 1000
    let nextAt = performance.now() + gap()
    let raf = 0
    const spawn = (now: number) => {
      const el = document.createElementNS(NS, 'circle')
      el.setAttribute('r', reply ? '2.6' : '3.2')
      el.setAttribute('class', reply ? 'packet is-reply' : 'packet')
      g.appendChild(el)
      packets.push({ el, born: now, speed: 1 })
    }
    const tick = (now: number) => {
      const { dur, colour } = live.current
      if (now - nextAt > 2000) nextAt = now // tab was asleep: don't flood
      while (nextAt <= now) {
        spawn(nextAt) // born at its true arrival time, so it starts at the right spot along the line
        nextAt += gap()
      }
      const len = p.getTotalLength()
      packets = packets.filter((k) => {
        const t = ((now - k.born) / 1000 / dur) * k.speed
        if (t >= 1) {
          k.el.remove()
          return false
        }
        const pt = p.getPointAtLength((reverse ? 1 - t : t) * len)
        k.el.setAttribute('cx', String(pt.x))
        k.el.setAttribute('cy', String(pt.y))
        if (reply) {
          k.el.setAttribute('fill', '#fff')
          k.el.setAttribute('stroke', colour)
          k.el.setAttribute('stroke-width', '1.6')
        } else k.el.setAttribute('fill', colour)
        return true
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      packets.forEach((k) => k.el.remove())
    }
  }, [reverse, reply])

  return (
    <>
      <path ref={guide} d={path} fill="none" stroke="none" />
      <g ref={group} />
    </>
  )
}
