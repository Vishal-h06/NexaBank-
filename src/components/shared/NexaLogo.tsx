import React from 'react';

interface NexaLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md';
}

export const NexaLogo: React.FC<NexaLogoProps> = ({ variant = 'dark', size = 'md' }) => {
  const iconSize = size === 'sm' ? 28 : 32;
  const isAlwaysLight = variant === 'light';

  return (
    <div className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect
          width="32"
          height="32"
          rx="6"
          className={
            isAlwaysLight
              ? 'fill-white'
              : 'fill-[#142B4A] dark:fill-[#2B5486]'
          }
        />
        <path
          d="M9 22.5V9.5H12.2L19.8 18.6V9.5H23V22.5H19.9L12.2 13.3V22.5H9Z"
          className={isAlwaysLight ? 'fill-[#142B4A]' : 'fill-white'}
        />
        <rect
          x="19.8"
          y="9.5"
          width="3.2"
          height="3.2"
          className={isAlwaysLight ? 'fill-[#168C65]' : 'fill-[#65C4A2]'}
        />
      </svg>
      <span
        className={`font-bold tracking-tight ${size === 'sm' ? 'text-[17px]' : 'text-[19px]'} ${
          isAlwaysLight ? 'text-white' : 'text-[var(--nb-brand-text)]'
        }`}
      >
        NexaBank
      </span>
    </div>
  );
};
