import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  showText?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'md',
  inverted = false,
  showText = true,
}) => {
  const iconBox =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  const textSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-3xl' : 'text-xl';

  return (
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${iconBox} rounded-xl bg-[#0F172A] flex items-center justify-center shrink-0 ${
          inverted ? 'ring-1 ring-white/20' : 'shadow-sm'
        }`}
      >
        <svg
          viewBox="0 0 512 512"
          className="w-full h-full p-1"
          aria-hidden="true"
        >
          <rect
            x="34"
            y="34"
            width="444"
            height="444"
            rx="88"
            fill="none"
            stroke="#334155"
            strokeWidth="10"
          />
          <circle
            cx="232"
            cy="240"
            r="68"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="36"
          />
          <path
            d="M292 252 L356 252 Q382 252 382 278 L382 374"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="36"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="152" cy="356" r="56" fill="#0F172A" />
          <path
            d="M118 358 L142 382 L192 326"
            fill="none"
            stroke="#10B981"
            strokeWidth="28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="336" y="106" width="52" height="18" rx="9" fill="#10B981" />
        </svg>
      </div>
      {showText && (
        <span
          className={`${textSize} font-extrabold tracking-tight whitespace-nowrap ${
            inverted ? 'text-white' : 'text-[#0F172A]'
          }`}
        >
          مُنجز
        </span>
      )}
    </div>
  );
};
