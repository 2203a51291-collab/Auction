import { useMemo, useState } from 'react'
import { hasSupabaseAuthConfig, mapSupabaseUser, supabase } from '../lib/supabase'

const enableGoogleAuth = import.meta.env.VITE_SUPABASE_GOOGLE_ENABLED === 'true'

export default function LoginScreen({ onLogin, onError }) {
  const [mode, setMode] = useState('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const disabledReason = useMemo(() => {
    if (!hasSupabaseAuthConfig) {
      return 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in frontend/.env'
    }
    return ''
  }, [])

  const handlePasswordAuth = async (event) => {
    event.preventDefault()

    if (!supabase) {
      onError('Supabase not configured in frontend/.env')
      return
    }

    setLoading(true)

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              name: name.trim() || undefined
            }
          }
        })

        if (error) {
          onError(error.message)
          return
        }

        if (data.user) {
          onLogin(mapSupabaseUser(data.user))
        } else {
          onError('Sign-up successful. Check your email if confirmation is enabled.')
        }

        return
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        onError(error.message)
        return
      }

      onLogin(mapSupabaseUser(data.user))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleAuth = async () => {
    if (!supabase) {
      onError('Supabase not configured in frontend/.env')
      return
    }

    setLoading(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin
      }
    })

    if (error) {
      onError(error.message)
    }

    setLoading(false)
  }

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
        <p className="mt-2 text-sm text-slate-300">Use Supabase Auth to continue.</p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`rounded-lg px-3 py-2 text-sm ${mode === 'signin' ? 'bg-cyan-300 text-slate-950' : 'bg-slate-800 text-white'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`rounded-lg px-3 py-2 text-sm ${mode === 'signup' ? 'bg-cyan-300 text-slate-950' : 'bg-slate-800 text-white'}`}
          >
            Sign Up
          </button>
        </div>

        <form className="mt-4 space-y-3" onSubmit={handlePasswordAuth}>
          {mode === 'signup' ? (
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Display name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-white outline-none"
            />
          ) : null}

          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Email"
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-white outline-none"
          />

          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            minLength={6}
            required
            className="w-full rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-white outline-none"
          />

          <button
            type="submit"
            disabled={Boolean(disabledReason) || loading}
            className="w-full rounded-lg bg-cyan-300 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {loading ? 'Please wait...' : mode === 'signup' ? 'Create account' : 'Sign in'}
          </button>
        </form>

        {enableGoogleAuth ? (
          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={Boolean(disabledReason) || loading}
            className="mt-3 w-full rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900 disabled:opacity-60"
          >
            Continue with Google (Supabase)
          </button>
        ) : null}

        {disabledReason && <p className="mt-4 text-sm text-rose-300">{disabledReason}</p>}
      </div>
    </section>
  )
}
