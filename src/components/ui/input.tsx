import * as React from "react"

import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, onChange, onFocus, onBlur, value, ...props }, ref) => {
    const [isFocused, setIsFocused] = React.useState(false)

    const normalizeNumericString = React.useCallback((input: string): string => {
      const cleaned = input.replace(/,/g, "").replace(/[^\d.-]/g, "")
      const hasDot = cleaned.includes(".")
      const [whole, ...rest] = cleaned.split(".")
      const normalizedWhole = whole.replace(/(?!^)-/g, "")
      const normalizedFraction = rest.join("")
      return hasDot ? `${normalizedWhole}.${normalizedFraction}` : normalizedWhole
    }, [])

    const rawValue = React.useMemo(() => {
      if (value === null || value === undefined) return ""
      if (typeof value === "number") return Number.isFinite(value) ? String(value) : ""
      if (typeof value === "string") return normalizeNumericString(value)
      return ""
    }, [normalizeNumericString, value])

    const formattedValue = React.useMemo(() => {
      if (rawValue === "") return ""
      const parsed = Number(rawValue)
      if (!Number.isFinite(parsed)) return rawValue
      return parsed.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    }, [rawValue])

    if (type === "number") {
      return (
        <input
          type="text"
          inputMode="decimal"
          className={cn(
            "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          ref={ref}
          value={isFocused ? rawValue : formattedValue}
          onFocus={(e) => {
            setIsFocused(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setIsFocused(false)
            onBlur?.(e)
          }}
          onChange={(e) => {
            const normalized = normalizeNumericString(e.target.value)
            if (!onChange) return
            const patchedEvent = {
              ...e,
              target: { ...e.target, value: normalized },
              currentTarget: { ...e.currentTarget, value: normalized },
            } as React.ChangeEvent<HTMLInputElement>
            onChange(patchedEvent)
          }}
          {...props}
        />
      )
    }

    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        value={value}
        onChange={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }
