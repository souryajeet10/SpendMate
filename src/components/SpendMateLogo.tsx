import React from 'react';

interface SpendMateLogoProps {
  size?: number;
  className?: string;
}

export const SpendMateLogo: React.FC<SpendMateLogoProps> = ({
  size = 36,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* MateOne Series Warm Amber Backdrop */}
      <rect width="128" height="128" rx="28" fill="#F9C145" />

      {/* Bold Rounded White "S" Monogram */}
      <path
        d="M 83 36 C 72 24, 45 26, 45 44 C 45 62, 83 66, 83 84 C 83 102, 56 104, 45 92"
        stroke="#FFFFFF"
        strokeWidth="27"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Coral Coin Motif in Upper S Terminal (mirrors MessMate spoon highlight) */}
      <circle cx="83" cy="36" r="8.5" fill="#E57339" />
      <path
        d="M 78.2 35.5 A 5.2 5.2 0 0 1 82.8 30.8"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Coral 3-Bar Spend Motif in Lower S Terminal (mirrors MessMate 3-prong fork) */}
      <rect x="38.5" y="90.5" width="3.2" height="7" rx="1.6" fill="#E57339" />
      <rect x="43.4" y="86.5" width="3.2" height="11" rx="1.6" fill="#E57339" />
      <rect x="48.3" y="88.5" width="3.2" height="9" rx="1.6" fill="#E57339" />
    </svg>
  );
};
