import { Link, useNavigate } from "react-router-dom"
import { useState, useEffect } from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/contexts/AuthContext"
import { AlertTriangle, Eye, EyeOff } from "lucide-react"

export default function Login() {
  const navigate = useNavigate()
  const { signIn, user, loading } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const loginBackground = "/svg/Background%20Pattern.svg"

  // Redirect if already logged in
  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard")
    }
  }, [user, loading, navigate])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)

    try {
      const { error, needsMfa } = await signIn(email, password)

      if (error) {
        // Provide more specific error messages based on error type
        let errorMessage = "Failed to sign in. Please check your credentials."
        
        if (error.message) {
          if (error.message === "Your account is inactive. Contact an administrator.") {
            errorMessage = error.message
          } else if (error.message === "Your account has been suspended. Contact an administrator.") {
            errorMessage = error.message
          } else if (error.message === "Access denied. Your account is not available. Contact an administrator.") {
            errorMessage = error.message
          } else if (error.message.includes("Invalid login credentials") || error.message.includes("Invalid credentials")) {
            errorMessage = "Invalid email or password. Please try again."
          } else if (error.message.includes("Email not confirmed")) {
            errorMessage = "Please verify your email address before signing in."
          } else if (error.message.includes("User not found")) {
            errorMessage = "No account found with this email address."
          } else if (error.message.includes("Too many requests")) {
            errorMessage = "Too many login attempts. Please try again later."
          } else {
            errorMessage = error.message
          }
        }
        
        setError(errorMessage)
        setIsSubmitting(false)
      } else if (needsMfa) {
        navigate('/mfa-verify')
      } else {
        navigate("/dashboard")
      }
    } catch (err: any) {
      console.error('Login form error:', err)
      setError("An unexpected error occurred. Please try again.")
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background p-4">
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-50"
        style={{ backgroundImage: `url(${loginBackground})` }}
      />
      <div className={cn("relative z-10 flex flex-col gap-6 w-full max-w-4xl")}>
        <Card className="overflow-hidden p-0">
          <CardContent className="grid p-0 md:grid-cols-2 md:items-center">
            <form 
              onSubmit={handleSubmit}
              className="p-6 md:p-8 md:flex md:flex-col md:justify-center md:min-h-[600px]"
            >
              <FieldGroup>
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold">Welcome back</h1>
                  <p className="text-muted-foreground text-balance">
                    Login to your Acme Inc account
                  </p>
                </div>
                {error && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    <span>{error}</span>
                  </div>
                )}
                <Field>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <Input
                    id="email"
                    type="email"
                    placeholder="m@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={isSubmitting}
                  />
                </Field>
                <Field>
                  <div className="flex items-center">
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <Link
                      to="/forgot-password"
                      className="ml-auto text-sm underline-offset-2 hover:underline"
                    >
                      Forgot your password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input 
                      id="password" 
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required 
                      disabled={isSubmitting}
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="absolute right-0 top-0 h-full w-10 hover:bg-transparent"
                      onClick={() => setShowPassword(!showPassword)}
                      disabled={isSubmitting}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <Eye className="h-4 w-4 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </Field>
                <Field>
                  <Button type="submit" className="w-full" disabled={isSubmitting}>
                    {isSubmitting ? "Signing in..." : "Login"}
                  </Button>
                </Field>
                <FieldDescription className="text-center">
                  Having trouble signing in? <a href="#" className="underline-offset-2 hover:underline">Contact admin</a>
                </FieldDescription>
              </FieldGroup>
            </form>
            <div className="relative hidden md:flex min-h-[600px] items-center justify-center overflow-hidden bg-[#2f53a4] p-8">
              <div className="pointer-events-none absolute -left-20 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-20 -right-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
              <div className="relative text-center text-white">
                <div className="mx-auto mb-5 flex h-28 w-28 items-center justify-center">
                  <img
                    src="/svg/micro-finance-system-favicon.svg"
                    alt="Micro-Finance System"
                    className="h-full w-full object-contain"
                  />
                </div>
                <h2 className="whitespace-nowrap text-xl font-semibold leading-none tracking-tight">
                  Micro-Finance System
                </h2>
                <p className="mt-2.5 whitespace-nowrap text-sm font-medium leading-none text-white/95">
                  Microfinance Core Banking &amp; Loan Management System
                </p>
                <div className="mx-auto mt-4 h-px w-24 bg-white/35" />
                <p className="mt-3 whitespace-nowrap text-sm italic font-medium tracking-wide text-white/85">
                  Powering Smart Lending Operations
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
