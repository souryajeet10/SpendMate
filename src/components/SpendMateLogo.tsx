import React, { useState } from 'react';

interface SpendMateLogoProps {
  size?: number;
  className?: string;
}

export const SpendMateLogo: React.FC<SpendMateLogoProps> = ({
  size = 40,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 ${className}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="smLogoGrad" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FDB927" />
            <stop offset="100%" stopColor="#F96302" />
          </linearGradient>
        </defs>
        <rect width="128" height="128" rx="28" fill="url(#smLogoGrad)" />
        <path
          d="M 28 92 V 46 C 28 38, 38 35, 44 42 L 64 64 L 84 42 C 90 35, 100 38, 100 46 V 92"
          stroke="#FFFFFF"
          strokeWidth="18"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="72" y="64" width="38" height="30" rx="9" fill="#FB923C" stroke="#FFFFFF" strokeWidth="3" />
        <circle cx="100" cy="79" r="4" fill="#FFFFFF" />
      </svg>
    );
  }

  return (
    <img
      src="/assets/aistudio/Modern_Orange_Wallet_M_Icon_ea7422db.png"
      alt="SpendMate logo"
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      style={{ width: size, height: size }}
      className={`rounded-[22%] object-cover shrink-0 shadow-[0_4px_12px_-2px_rgba(249,115,22,0.3)] ${className}`}
    />
  );
};
