import React from 'react';

interface CornerBracketsProps {
  color?: string;
}

/**
 * Engineering-blueprint corner brackets shared across cards, folders, and lab panels.
 */
export function CornerBrackets({ color = '#F26419' }: CornerBracketsProps) {
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[1px] -left-[1px] w-3 h-3 border-t-2 border-l-2 rounded-tl-xl"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[1px] -right-[1px] w-3 h-3 border-t-2 border-r-2 rounded-tr-xl"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[1px] -left-[1px] w-3 h-3 border-b-2 border-l-2 rounded-bl-xl"
        style={{ borderColor: color }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[1px] -right-[1px] w-3 h-3 border-b-2 border-r-2 rounded-br-xl"
        style={{ borderColor: color }}
      />
    </>
  );
}

