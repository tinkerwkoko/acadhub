import { useState, type Ref } from 'react';
import { Check, Eye, EyeOff } from 'lucide-react';
import { evaluatePasswordStrength } from '@acadhub/shared';

interface PasswordInputProps {
  id: string;
  name?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  showStrength?: boolean;
  rightSlot?: React.ReactNode;
  placeholder?: string;
  autoComplete?: string;
  inputRef?: Ref<HTMLInputElement>;
}

export function PasswordInput({
  id,
  name = 'password',
  label,
  value,
  onChange,
  showStrength = false,
  rightSlot,
  placeholder = 'Enter your password',
  autoComplete = 'new-password',
  inputRef
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const strength = evaluatePasswordStrength(value);
  const rules = [
    strength.withinMaxBytes
      ? { label: '8 or more characters', met: strength.hasMinLength }
      : { label: 'Too long, use 72 characters or fewer', met: false },
    { label: 'A capital letter', met: strength.hasUppercase },
    { label: 'A small letter', met: strength.hasLowercase },
    { label: 'A number', met: strength.hasNumber }
  ];

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-4">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {rightSlot}
      </div>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          required
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onInput={(e) => {
            const next = e.currentTarget.value;
            if (next !== value) {
              onChange(next);
            }
          }}
          placeholder={placeholder}
          aria-describedby={showStrength ? `${id}-rules` : undefined}
          className="auth-field !pr-14"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-1.5 top-1/2 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slateWarm transition-colors hover:text-ink"
        >
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>

      {showStrength ? (
        <ul id={`${id}-rules`} className="mt-3 flex flex-wrap gap-2 text-sm">
          {rules.map((rule) => (
            <li
              key={rule.label}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${rule.met ? 'bg-wineSoft font-semibold text-wine' : 'bg-oat text-slateWarm'}`}
            >
              {rule.met ? <Check size={14} strokeWidth={3} aria-label="Done:" /> : null}
              {rule.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
