import { Link } from "react-router-dom"
import { useState } from "react"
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
import { AlertTriangle, CheckCircle } from "lucide-react"

export default function ForgotPassword() {
  const { resetPassword } = useAuth()
  const [email, setEmail] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)
    setIsSubmitting(true)

    try {
      const { error } = await resetPassword(email)

      if (error) {
        // Provide more specific error messages based on error type
        let errorMessage = "Failed to send password reset email. Please try again."
        
        if (error.message) {
          if (error.message.includes("Invalid email") || error.message.includes("email")) {
            errorMessage = "Please enter a valid email address."
          } else if (error.message.includes("User not found") || error.message.includes("not found")) {
            errorMessage = "No account found with this email address."
          } else if (error.message.includes("Too many requests")) {
            errorMessage = "Too many requests. Please try again later."
          } else {
            errorMessage = error.message
          }
        }
        
        setError(errorMessage)
        setIsSubmitting(false)
      } else {
        setSuccess(true)
        setIsSubmitting(false)
      }
    } catch (err: any) {
      console.error('Password reset form error:', err)
      setError("An unexpected error occurred. Please try again.")
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className={cn("flex flex-col gap-6 w-full max-w-4xl")}>
        <Card className="overflow-hidden p-0">
          <CardContent className="grid p-0 md:grid-cols-2 md:items-center">
            <form onSubmit={handleSubmit} className="p-6 md:p-8 md:flex md:flex-col md:justify-center md:min-h-[600px]">
              <FieldGroup>
                <div className="flex flex-col items-center gap-2 text-center">
                  <h1 className="text-2xl font-bold">Forgot Password?</h1>
                  <p className="text-muted-foreground text-balance">
                    Enter your email address and we'll send you a link to reset your password
                  </p>
                </div>
                {error && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    <span>{error}</span>
                  </div>
                )}
                {success && (
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-green-500/10 border border-green-500/20 text-green-600 dark:text-green-400 text-sm">
                    <CheckCircle className="h-4 w-4" />
                    <span>Password reset email sent! Please check your inbox and follow the instructions.</span>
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
                    disabled={isSubmitting || success}
                  />
                </Field>
                <Field>
                  <Button type="submit" className="w-full" disabled={isSubmitting || success}>
                    {isSubmitting ? "Sending..." : success ? "Email Sent" : "Send Reset Link"}
                  </Button>
                </Field>
                <FieldDescription className="text-center">
                  Remember your password?{" "}
                  <Link to="/" className="underline-offset-2 hover:underline">
                    Back to login
                  </Link>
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

