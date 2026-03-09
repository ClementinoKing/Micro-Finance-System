import * as React from "react"
import { CalendarIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

interface DatePickerSimpleProps {
  id?: string
  value?: string | null
  placeholder?: string
  disabled?: boolean
  className?: string
  min?: string
  max?: string
  onValueChange: (value: string) => void
}

const parseDateValue = (value?: string | null): Date | undefined => {
  if (!value) return undefined
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return undefined
  const parsed = new Date(year, month - 1, day)
  if (Number.isNaN(parsed.getTime())) return undefined
  return parsed
}

const toDateValue = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

const formatDateLabel = (date?: Date): string => {
  if (!date) return ""
  return date.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  })
}

const formatInputDate = (date?: Date): string => {
  if (!date) return ""
  const day = String(date.getDate()).padStart(2, "0")
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const year = date.getFullYear()
  return `${day}-${month}-${year}`
}

const parseTypedDate = (raw: string): Date | undefined => {
  const value = raw.trim()
  if (!value) return undefined

  const dmyMatch = value.match(/^(\d{2})-(\d{2})-(\d{4})$/)
  if (!dmyMatch) return undefined

  const day = Number(dmyMatch[1])
  const month = Number(dmyMatch[2])
  const year = Number(dmyMatch[3])
  const parsed = new Date(year, month - 1, day)
  if (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  ) {
    return parsed
  }
  return undefined
}

const isWithinBounds = (date: Date, minDate?: Date, maxDate?: Date): boolean => {
  if (minDate && date < minDate) return false
  if (maxDate && date > maxDate) return false
  return true
}

export function DatePickerSimple({
  id,
  value,
  placeholder = "DD-MM-YYYY",
  disabled = false,
  className,
  min,
  max,
  onValueChange,
}: DatePickerSimpleProps) {
  const [open, setOpen] = React.useState(false)
  const [isFocused, setIsFocused] = React.useState(false)

  const selectedDate = React.useMemo(() => parseDateValue(value), [value])
  const minDate = React.useMemo(() => parseDateValue(min), [min])
  const maxDate = React.useMemo(() => parseDateValue(max), [max])
  const [month, setMonth] = React.useState<Date | undefined>(selectedDate)
  const [inputValue, setInputValue] = React.useState<string>(formatDateLabel(selectedDate))

  React.useEffect(() => {
    setInputValue(isFocused ? formatInputDate(selectedDate) : formatDateLabel(selectedDate))
    if (selectedDate) {
      setMonth(selectedDate)
    }
  }, [selectedDate, isFocused])

  const isDisabledDate = React.useCallback(
    (date: Date) => !isWithinBounds(date, minDate, maxDate),
    [maxDate, minDate]
  )

  return (
    <div className={cn("relative w-full", className)}>
      <input
        id={id}
        type="text"
        value={inputValue}
        placeholder={placeholder || "DD-MM-YYYY"}
        disabled={disabled}
        onFocus={() => {
          setIsFocused(true)
          setInputValue(formatInputDate(selectedDate))
        }}
        onChange={(event) => {
          const raw = event.target.value
          setInputValue(raw)

          const parsed = parseTypedDate(raw)
          if (!parsed) return
          if (!isWithinBounds(parsed, minDate, maxDate)) return

          onValueChange(toDateValue(parsed))
          setMonth(parsed)
        }}
        onBlur={() => {
          setIsFocused(false)
          const parsed = parseTypedDate(inputValue)
          if (!parsed || !isWithinBounds(parsed, minDate, maxDate)) {
            setInputValue(formatDateLabel(selectedDate))
            return
          }

          onValueChange(toDateValue(parsed))
          setInputValue(formatDateLabel(parsed))
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault()
            setOpen(true)
          }
        }}
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 pr-10 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        )}
      />

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2 text-muted-foreground hover:bg-transparent hover:text-foreground"
            aria-label="Select date"
          >
            <CalendarIcon className="h-4 w-4" />
            <span className="sr-only">Select date</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[10060] w-auto overflow-hidden p-0" align="end" sideOffset={8}>
          <Calendar
            mode="single"
            selected={selectedDate}
            month={month}
            onMonthChange={setMonth}
            captionLayout="dropdown"
            disabled={isDisabledDate}
            onSelect={(nextDate) => {
              if (!nextDate) return
              onValueChange(toDateValue(nextDate))
              setInputValue(formatDateLabel(nextDate))
              setMonth(nextDate)
              setOpen(false)
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
