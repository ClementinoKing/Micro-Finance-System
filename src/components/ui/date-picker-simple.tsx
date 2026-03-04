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
  return new Date(year, month - 1, day)
}

const toDateValue = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

const formatDateLabel = (date?: Date): string => {
  if (!date) return "Select date"
  return date.toLocaleDateString()
}

export function DatePickerSimple({
  id,
  value,
  placeholder = "Select date",
  disabled = false,
  className,
  min,
  max,
  onValueChange,
}: DatePickerSimpleProps) {
  const [open, setOpen] = React.useState(false)

  const selectedDate = React.useMemo(() => parseDateValue(value), [value])
  const minDate = React.useMemo(() => parseDateValue(min), [min])
  const maxDate = React.useMemo(() => parseDateValue(max), [max])

  const isDisabledDate = React.useCallback(
    (date: Date) => {
      if (minDate && date < minDate) return true
      if (maxDate && date > maxDate) return true
      return false
    },
    [maxDate, minDate]
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          id={id}
          disabled={disabled}
          className={cn(
            "w-full justify-between text-left font-normal",
            !selectedDate && "text-muted-foreground",
            className
          )}
        >
          <span>{selectedDate ? formatDateLabel(selectedDate) : placeholder}</span>
          <CalendarIcon className="h-4 w-4 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="z-[10060] w-auto overflow-hidden p-0" align="start">
        <Calendar
          mode="single"
          selected={selectedDate}
          defaultMonth={selectedDate}
          captionLayout="dropdown"
          disabled={isDisabledDate}
          onSelect={(nextDate) => {
            if (!nextDate) return
            onValueChange(toDateValue(nextDate))
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
