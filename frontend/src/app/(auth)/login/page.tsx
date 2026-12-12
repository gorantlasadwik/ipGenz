"use client"

import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { api } from "@/lib/api"
import { ArrowLeft } from "lucide-react"

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [isPremiumLogin, setIsPremiumLogin] = useState(false)

  const handleLogin = async (e: React.FormEvent, forceConfirm = false) => {
    if (e) e.preventDefault()
    setLoading(true)
    setError("")

    try {
      const data = await api.login(email, password, forceConfirm)
      // In a real app, store data.access_token securely (e.g., HTTP-only cookie or localStorage for dev)
      localStorage.removeItem("profileId")
      localStorage.setItem("token", data.access_token)
      if (data.user?.isDemo) {
        localStorage.setItem("isDemo", "true")
      } else {
        localStorage.setItem("isDemo", "false")
      }

      if (data.user?.email === "srk@ipgenz.com" || email.toLowerCase() === "srk") {
        localStorage.setItem("isSrk", "true")
      } else {
        localStorage.setItem("isSrk", "false")
      }

      if (data.user?.isPremiumTrial) {
        localStorage.setItem("isPremiumTrial", "true")
        localStorage.setItem("trialExpiry", data.user?.trialExpiry || "")
        
        // Check if already expired
        const expiryTime = data.user?.trialExpiry ? new Date(data.user.trialExpiry).getTime() : 0;
        if (expiryTime && Date.now() > expiryTime) {
          router.push("/subscription")
          return
        }
      } else {
        localStorage.setItem("isPremiumTrial", "false")
        localStorage.removeItem("trialExpiry")
      }
      
      router.push("/profiles")
    } catch (err: any) {
      if (err.requiresConfirmation || err.status === 409) {
        const confirmLogout = window.confirm(err.message || "This account is already logged in on another device or IP. Do you want to log out the other device and sign in here?");
        if (confirmLogout) {
          handleLogin(null as any, true);
          return;
        }
      }
      setError(err.message || "An error occurred during login")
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
        style={{ backgroundImage: `url('https://image.tmdb.org/t/p/original/8rpDcsfLJypbO6vtecsmREWE4Ih.jpg')` }}
      />
      <div className="absolute inset-0 bg-black/80 z-10" />

      {/* Login Form */}
      <div className="relative z-20 w-full max-w-md p-10 bg-black/70 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl">
        <h1 className="text-4xl font-black text-white mb-8 tracking-tight">
          {isPremiumLogin ? "Premium Sign In" : "Sign In"}
        </h1>
        
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 text-red-500 px-4 py-3 rounded-lg mb-6 text-sm font-medium">
            {error}
          </div>
        )}

        <form className="space-y-6" onSubmit={handleLogin}>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">
              {isPremiumLogin ? "Premium Trial Username" : "Email Address"}
            </label>
            <input 
              type={email.toLowerCase() === "srk" ? "text" : (isPremiumLogin ? "text" : "email")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
              placeholder={isPremiumLogin ? "Enter 15-digit username" : "name@example.com"}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-white/70 mb-2">Password</label>
            <input 
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
              placeholder="••••••••"
            />
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-primary hover:bg-primary/90 text-white font-bold py-4 rounded-lg transition-colors mt-2 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="mt-8 flex flex-col gap-3 text-sm">
          <div>
            <button
              type="button"
              onClick={() => {
                setIsPremiumLogin(!isPremiumLogin);
                setEmail("");
                setPassword("");
                setError("");
              }}
              className="text-primary hover:text-primary/80 transition-colors font-semibold"
            >
              {isPremiumLogin ? "Regular User? Sign in here" : "Premium Trial User? Sign in here"}
            </button>
          </div>
          <div className="text-white/50">
            New to IPGENZ?{' '}
            <Link href="/signup" className="text-white hover:text-primary transition-colors font-medium">
              Sign up now.
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
