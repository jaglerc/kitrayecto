import type { ReactNode } from "react";

interface InputProps {
    value: string;
    onChange: (value: string) => void;

    type?: string;
    placeholder?: string;
    autoComplete?: string;
    inputMode?: "none" | "text" | "tel" | "url" | "email" | "numeric" | "decimal" | "search";

    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
    rightIconLabel?: string;

    onRightIconClick?: () => void;

    disabled?: boolean;
}

export default function Input({
    value,
    onChange,
    type = "text",
    placeholder,
    autoComplete,
    inputMode,
    leftIcon,
    rightIcon,
    rightIconLabel,
    onRightIconClick,
    disabled = false,
}: InputProps) {
    return (
        <div className="relative flex w-full max-w-sm items-center">
            {leftIcon && (
                <span className="absolute left-4 flex items-center text-gray-400 pointer-events-none">
                    {leftIcon}
                </span>
            )}

            <input
                type={type}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                autoComplete={autoComplete}
                inputMode={inputMode}
                disabled={disabled}
                className={`
                    w-full
                    h-14
                    bg-white
                    border
                    border-gray-200
                    rounded-xl
                    text-gray-700
                    placeholder-gray-400
                    text-base
                    focus:outline-none
                    focus:border-gray-300
                    shadow-sm
                    transition-all
                    disabled:bg-gray-100
                    disabled:cursor-not-allowed
                    ${leftIcon ? "pl-12" : "pl-4"}
                    ${rightIcon ? "pr-12" : "pr-4"}
                `}
            />

            {rightIcon && (
                <button
                    type="button"
                    aria-label={rightIconLabel}
                    title={rightIconLabel}
                    onClick={onRightIconClick}
                    disabled={disabled}
                    className="absolute right-1 flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:text-gray-700 focus-visible:outline-2 focus-visible:outline-amber-600 disabled:opacity-50"
                >
                    {rightIcon}
                </button>
            )}
        </div>
    );
}
