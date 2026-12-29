// Full Loop's LLM proxy: holds the DeepSeek key as a secret and forwards chat requests from the site.
// Only the site's own origins are allowed, each visitor is rate-limited, and the model and reply length are fixed here,
// so the endpoint is no use for anything but the app.

const MAX_INPUT_CHARS = 80_000 // a long tutor conversation is ~30k
const MAX_TOKENS = 3000

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || ''
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)
    const ok = allowed.includes(origin)
    const cors = {
      'Access-Control-Allow-Origin': ok ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    const reply = (status, message) => new Response(JSON.stringify({ error: { message } }), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors })
    if (!ok) return reply(403, 'Not allowed from this site.')
    const path = new URL(req.url).pathname
    if (req.method !== 'POST' || path !== '/v1/chat/completions') return reply(404, 'Not found.')

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown'
    if (env.LIMITER) {
      const { success } = await env.LIMITER.limit({ key: ip })
      if (!success) return reply(429, 'Too many requests. Wait a minute and try again.')
    }

    let body
    try {
      body = await req.json()
    } catch {
      return reply(400, 'Bad request.')
    }
    const messages = Array.isArray(body?.messages) ? body.messages : null
    if (!messages || !messages.length || messages.some((m) => !['system', 'user', 'assistant'].includes(m?.role) || typeof m?.content !== 'string')) return reply(400, 'Bad request.')
    if (messages.reduce((n, m) => n + m.content.length, 0) > MAX_INPUT_CHARS) return reply(413, 'This conversation is too long. Start over to continue.')

    const upstream = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL || 'deepseek-chat',
        messages,
        stream: true,
        max_tokens: Math.min(Number(body.max_tokens) || 2000, MAX_TOKENS),
        ...(body?.response_format?.type === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
      }),
    })
    // pass DeepSeek's status through (402 = out of credit), but never its headers
    return new Response(upstream.body, { status: upstream.status, headers: { ...cors, 'Content-Type': upstream.headers.get('Content-Type') || 'text/event-stream', 'Cache-Control': 'no-store' } })
  },
}
