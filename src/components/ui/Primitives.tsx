"use client";

import React from "react";
import { X } from "lucide-react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  fullWidth?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  fullWidth = false,
  className = "",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-[6px] font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#C5A059] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer select-none";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary:
      "bg-[#C5A059] text-[#0B1410] font-semibold hover:bg-[#D4B36F] active:bg-[#B48E48] border border-[#D4B36F]",
    secondary:
      "bg-[#1B2622] text-[#F2EFE9] hover:bg-[#23322D] active:bg-[#141D1A] border border-[rgba(197,160,89,0.45)]",
    ghost:
      "bg-[#111715]/70 text-[#C2D0C8] hover:text-[#F2EFE9] hover:bg-[#1B2622] border border-white/20",
    danger:
      "bg-[#C25140] text-[#F2EFE9] hover:bg-[#D15E4C] active:bg-[#A64031] border border-[#D15E4C]",
  };

  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "h-9 px-3 text-xs",
    md: "h-11 px-4 text-sm",
    lg: "h-12 px-5 text-base",
  };

  return (
    <button
      type={rest.type ?? "button"}
      disabled={disabled}
      className={`${base} ${variants[variant]} ${sizes[size]} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

interface CardProps {
  children: React.ReactNode;
  accent?: boolean;
  className?: string;
}

export function Card({ children, accent = false, className = "" }: CardProps) {
  return (
    <div
      className={`${
        accent ? "casino-card-brass" : "casino-card"
      } p-4 ${className}`}
    >
      {children}
    </div>
  );
}

interface SectionHeadingProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}

export function SectionHeading({
  title,
  subtitle,
  right,
}: SectionHeadingProps) {
  return (
    <div className="flex items-end justify-between gap-3 border-b border-[rgba(197,160,89,0.22)] pb-2.5">
      <div>
        <h2 className="font-display text-base font-semibold text-[#EFECE6] tracking-wide">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[#9AAFA4]">{subtitle}</p>
        )}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
}

export function TextInput({
  label,
  helperText,
  error,
  className = "",
  id,
  ...rest
}: InputProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium tracking-wide text-[#9AAFA4]"
        >
          {label}
        </label>
      )}
      <input
        id={id}
        className={`h-11 w-full rounded-[6px] bg-[#0A100E] px-3.5 text-sm text-[#F2EFE9] placeholder-[#9AAFA4]/60 border ${
          error
            ? "border-[#C25140]"
            : "border-white/20 focus:border-[#C5A059]"
        } focus:outline-none transition-colors ${className}`}
        {...rest}
      />
      {error && <p className="text-xs text-[#B84A39]">{error}</p>}
      {!error && helperText && (
        <p className="text-xs text-[#9AAFA4]/80">{helperText}</p>
      )}
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export function Modal({ open, onClose, title, children }: ModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-[8px] bg-[#111715] border border-[rgba(197,160,89,0.4)] p-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="font-display text-base font-semibold text-[#EFECE6]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="rounded-[6px] p-1.5 text-[#9AAFA4] hover:bg-white/5 hover:text-[#EFECE6] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="rounded-[6px] border border-[#B84A39] bg-[#B84A39]/15 px-3.5 py-2.5 text-xs text-[#EFECE6]">
      {message}
    </div>
  );
}

interface CurrencyAmountProps {
  amount: number;
  signed?: boolean;
  stacked?: boolean;
  className?: string;
  unitClassName?: string;
}

/**
 * 長い通貨単位「でんたトーくん」が狭いスマホUIではみ出ないよう、
 * 数値(tabular-nums)と単位サイズを視覚的に分離して表示するコンポーネント。
 */
export function CurrencyAmount({
  amount,
  signed = false,
  stacked = false,
  className = "",
  unitClassName = "",
}: CurrencyAmountProps) {
  const formattedNumber = (() => {
    const absStr = Math.abs(amount).toLocaleString("ja-JP");
    if (signed) {
      if (amount > 0) return `+${absStr}`;
      if (amount < 0) return `-${absStr}`;
      return "0";
    }
    return amount.toLocaleString("ja-JP");
  })();

  if (stacked) {
    return (
      <span className={`inline-flex flex-col items-end leading-tight ${className}`}>
        <span className="tabular-nums whitespace-nowrap">{formattedNumber}</span>
        <span
          className={`text-[9px] font-normal tracking-normal text-[#9AAFA4] whitespace-nowrap ${unitClassName}`}
        >
          でんたトーくん
        </span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-baseline gap-1 max-w-full flex-wrap justify-end ${className}`}
    >
      <span className="tabular-nums whitespace-nowrap">{formattedNumber}</span>
      <span
        className={`text-[0.65em] min-w-0 font-normal tracking-normal text-[#9AAFA4] whitespace-nowrap ${unitClassName}`}
      >
        でんたトーくん
      </span>
    </span>
  );
}
