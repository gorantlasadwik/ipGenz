"use client"

import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { addPublicTV, beginSession } from "@/lib/account"
import { api } from "@/lib/api"
import { ArrowLeft } from "lucide-react"

export default function SignupPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [demo, setDemo] = useState(false)
  const [created, setCreated] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || created) return
    setLoading(true)
    setError("")

    let registered = false
    const address = email.trim().toLowerCase()
    try {
      await api.register(address, password)
      registered = true
      setCreated(true)
      beginSession(await api.login(address, password))
      setPassword("")
      const profile = await api.createProfile({ name: name.trim() || "My profile", profileType: "ADULT" })
      localStorage.setItem("profileId", profile.id)
      if (demo) {
        try {
          const providerId = await addPublicTV()
          sessionStorage.setItem('ipgenz.sync.' + profile.id, providerId)
        } catch {
          setError("Your account is ready. Open Providers to check the public playlist or retry the sync.")
          return
        }
      }
      router.replace("/home")
    } catch (err: unknown) {
      setError(registered ? "Account created. Sign in to finish setting up your profile." :
        err instanceof Error ? err.message : "Could not create your account.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex relative items-center justify-center">
      {/* Back Button */}
      <Link 
        href="/" 
        className="absolute top-8 left-8 z-20 flex items-center gap-2 text-white/60 hover:text-white bg-black/40 hover:bg-black/60 border border-white/10 px-4 py-2.5 rounded-xl transition-all duration-300 backdrop-blur-sm shadow-lg hover:border-white/20 hover:scale-105"
      >
        <ArrowLeft size={15} className="text-primary" />
        <span className="text-[10px] font-bold uppercase tracking-wider font-mono">Back to Home</span>
      </Link>

      {/* Background */}
      <div 
        className="absolute inset-0 bg-cover bg-center z-0"
        style={{ backgroundImage: `url('https://image.tmdb.org/t/p/original/mAJ84W6I8I272Da87qxcj2DpTOo.jpg')` }}
      />
      <div className="absolute inset-0 bg-black/80 z-10" />

      {/* Signup Form */}
      <div className="relative z-20 w-full max-w-md p-10 bg-black/70 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl">
        <h1 className="text-4xl font-black text-white mb-8 tracking-tight">Create Account</h1>
        
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 px-4 py-3 rounded-lg mb-6 text-sm font-medium">
            {error}
          </div>
        )}

        {created && !loading && <div className="mb-6 flex gap-4"><Link href="/login" className="underline">Sign in</Link><Link href="/providers" className="underline">Providers</Link></div>}
        <form className="space-y-4" onSubmit={handleSignup}>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">Full Name</label>
            <input 
              type="text" 
              value={name} maxLength={48} aria-label="Full name" autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
              placeholder="John Doe"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">Email Address</label>
            <input 
              type="email" aria-label="Email address" autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
              placeholder="name@example.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">Password</label>
            <input 
              type="password" aria-label="Password" autoComplete="new-password" minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
              placeholder="••••••••"
            />
          </div>
          <p className="text-xs text-zinc-400">Use at least 8 characters.</p>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/15 bg-white/5 p-4">
            <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={demo} onChange={e => setDemo(e.target.checked)} />
            <span><strong>Add the demo playlist</strong><span className="mt-1 block text-xs text-zinc-400">Import public live TV from IPTV-org. You can remove it in Providers. Channel availability varies.</span></span>
          </label>

          <button 
            type="submit" 
            disabled={loading || created}
            className="w-full bg-primary hover:bg-primary/90 text-white font-bold py-4 rounded-lg transition-colors mt-2 disabled:opacity-50"
          >
            {loading ? "Signing up..." : "Sign Up"}
          </button>
        </form>

        <div className="mt-8 text-white/50 text-sm">
          Already have an account?{' '}
          <Link href="/login" className="text-white hover:text-primary transition-colors font-medium">
            Sign in.
          </Link>
        </div>
      </div>
    </div>
  )
}
