import { useEffect, useMemo } from 'react'
import { jwtDecode } from 'jwt-decode'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

export default function LoginScreen({ onLogin, onError }) {
  const disabledReason = useMemo(() => {
    if (!clientId) return 'Missing VITE_GOOGLE_CLIENT_ID in frontend .env'
    if (!window.google?.accounts?.id) return 'Google Identity Services did not load'
    return ''
  }, [])

  useEffect(() => {
    if (!clientId) {
      onError('Set VITE_GOOGLE_CLIENT_ID in frontend/.env')
      return
    }

    if (!window.google?.accounts?.id) {
      onError('Google script missing. Check index.html')
      return
    }

    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        try {
          const decoded = jwtDecode(response.credential)
          const user = {
            userId: decoded.sub,
            name: decoded.name,
            email: decoded.email,
            image: decoded.picture
          }

          onLogin(user)
        } catch {
          onError('Failed to decode Google credential')
        }
      }
    })

    window.google.accounts.id.renderButton(document.getElementById('google-signin-btn'), {
      theme: 'filled_blue',
      size: 'large',
      text: 'continue_with',
      shape: 'pill'
    })
  }, [onError, onLogin])

  return (
    <section className="mx-auto grid min-h-screen max-w-5xl items-center gap-8 px-4 py-10 md:grid-cols-2">
      <div>
        <p className="text-sm uppercase tracking-[0.3em] text-amber-200">Real-Time Multiplayer</p>
        <h1 className="mt-3 text-4xl font-black leading-tight text-white md:text-6xl">
          IPL Auction War Room
        </h1>
        <p className="mt-4 text-slate-200">
          Sign in with Google, create a private room, and run an IPL-style auction with friends in
          real time.
        </p>
      </div>

      <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-8 shadow-2xl backdrop-blur">
        <h2 className="text-xl font-bold text-white">Login</h2>
        <p className="mt-2 text-sm text-slate-300">Use Google Identity Services to continue.</p>

        <div className="mt-6 flex min-h-[56px] items-center">
          <div id="google-signin-btn" />
        </div>

        {disabledReason && <p className="mt-4 text-sm text-rose-300">{disabledReason}</p>}
      </div>
    </section>
  )
}
