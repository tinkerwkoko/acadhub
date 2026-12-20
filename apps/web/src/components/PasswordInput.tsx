import { useState, type Ref } from 'react';
import { Eye, EyeOff } from 'lucide-react';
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

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-xs font-semibold text-ink">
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
          className="w-full px-4 py-3 pr-11 rounded-xl bg-body border border-divider text-sm text-ink focus:outline-none focus:border-wine"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-stoneWarm hover:text-ink p-1 cursor-pointer"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>

      {showStrength ? (
        <div className="mt-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 flex gap-1.5">
              {[1, 2, 3, 4].map((seg) => (
                <span
                  key={seg}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    seg <= strength.score
                      ? strength.score >= 3
                        ? 'bg-wine'
                        : 'bg-wineMuted'
                      : 'bg-oat'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] font-bold text-wine">{strength.label}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            <span className={strength.hasMinLength && strength.withinMaxBytes ? 'text-wine font-semibold' : 'text-stoneWarm'}>
              {strength.hasMinLength && strength.withinMaxBytes ? '✓ ' : '• '}8 to 72 characters
            </span>
            {!strength.withinMaxBytes ? (
              <span className="text-wine font-semibold">• Exceeds 72-byte limit</span>
            ) : null}
            <span className={strength.hasUppercase ? 'text-wine font-semibold' : 'text-stoneWarm'}>
              {strength.hasUppercase ? '✓ ' : '• '}1 uppercase letter
            </span>
            <span className={strength.hasLowercase ? 'text-wine font-semibold' : 'text-stoneWarm'}>
              {strength.hasLowercase ? '✓ ' : '• '}1 lowercase letter
            </span>
            <span className={strength.hasNumber ? 'text-wine font-semibold' : 'text-stoneWarm'}>
              {strength.hasNumber ? '✓ ' : '• '}1 number
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
