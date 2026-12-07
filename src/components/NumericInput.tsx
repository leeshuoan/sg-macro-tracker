"use client";

import { useEffect, useState } from "react";
import {
  formatCleanNumber,
  parseNumericInput,
  sanitizeNumericInput,
} from "@/lib/number-input";

interface NumericInputProps {
  value: number;
  onChange: (next: number) => void;
  allowDecimal?: boolean;
  min?: number;
  max?: number;
  maxDecimals?: number;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Controlled numeric input that fixes the classic "017" leading-zero bug:
 * - Allows clearing to "" without snapping back to "0" mid-edit.
 * - Strips leading zeros ("017" -> "17") while keeping "0." and "0.5" intact.
 * - Re-syncs smoothly when the parent updates `value` externally (e.g., portion scaling).
 */
export function NumericInput({
  value,
  onChange,
  allowDecimal = true,
  min = 0,
  max,
  maxDecimals = 1,
  placeholder,
  ariaLabel,
  className,
}: NumericInputProps) {
  const [text, setText] = useState<string>(() =>
    formatCleanNumber(value, maxDecimals)
  );
  const [isFocused, setIsFocused] = useState(false);

  // Sync from parent whenever external updates happen (e.g., multiplier button clicked)
  useEffect(() => {
    if (!isFocused) {
      setText(formatCleanNumber(value, maxDecimals));
    }
  }, [value, isFocused, maxDecimals]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const cleaned = sanitizeNumericInput(e.target.value, { allowDecimal });
    if (cleaned === null) return;

    setText(cleaned);

    if (cleaned === "" || cleaned.endsWith(".")) {
      return;
    }

    let parsed = parseNumericInput(cleaned, min);
    if (max !== undefined && parsed > max) parsed = max;
    onChange(parsed);
  }

  function handleBlur() {
    setIsFocused(false);
    let parsed = parseNumericInput(text, min);
    if (parsed < min) parsed = min;
    if (max !== undefined && parsed > max) parsed = max;
    const formatted = formatCleanNumber(parsed, maxDecimals);
    setText(formatted);
    if (parsed !== value) {
      onChange(parsed);
    }
  }

  return (
    <input
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => setIsFocused(true)}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
}
