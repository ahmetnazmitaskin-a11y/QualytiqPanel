"use client";

import type { CountryCode } from "libphonenumber-js/min";
import { CountrySelect } from "@/components/ui/country-select";
import { Input } from "@/components/ui/input";
import { formatNational } from "@/lib/countries";
import styles from "./country-select.module.css";

/** Ülke kodu listeden seçilir (bayrak + kod), numara ülke biçimine göre yazarken biçimlenir. */
export function PhoneField({
  id,
  country,
  onCountryChange,
  value,
  onValueChange,
  placeholder,
  invalid,
  describedBy,
  autoComplete = "tel-national",
}: {
  id: string;
  country: string;
  onCountryChange: (code: string) => void;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
  autoComplete?: string;
}) {
  return (
    <div className={styles.phone}>
      <CountrySelect variant="dial" value={country} onValueChange={(code) => { onCountryChange(code); onValueChange(formatNational(value, code as CountryCode)); }} />
      <Input
        id={id}
        type="tel"
        inputMode="tel"
        value={value}
        onChange={(event) => onValueChange(formatNational(event.target.value, country as CountryCode))}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
    </div>
  );
}
