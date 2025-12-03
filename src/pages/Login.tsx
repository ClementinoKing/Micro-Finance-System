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
import { AlertTriangle } from "lucide-react"

export default function Login() {
  const navigate = useNavigate()
  const { signIn, user, loading } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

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
      const { error } = await signIn(email, password)

      if (error) {
        // Provide more specific error messages based on error type
        let errorMessage = "Failed to sign in. Please check your credentials."
        
        if (error.message) {
          if (error.message.includes("Invalid login credentials") || error.message.includes("Invalid credentials")) {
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
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className={cn("flex flex-col gap-6 w-full max-w-4xl")}>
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
                  <Input 
                    id="password" 
                    type="password" 
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required 
                    disabled={isSubmitting}
                  />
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
            <div className="bg-muted relative hidden md:block min-h-[600px]">
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/20 to-secondary/20">
                <div className="text-center p-8">
                  <h2 className="text-2xl font-bold mb-2">Welcome</h2>
                  <p className="text-muted-foreground">Your financial future starts here</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
