"use client";

import React from "react";

interface HugoPenguinIconProps {
  size?: number;
  thinking?: boolean;
  className?: string;
}

/**
 * Custom UNSA penguin mascot SVG for Hugo with subtle eye blink and thinking scan animations.
 */
export function HugoPenguinIcon({
  size = 72,
  thinking = false,
  className = "",
}: HugoPenguinIconProps): React.JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${thinking ? "hugo-thinking " : ""}${className}`.trim()}
    >
      <path d="M10 34C10 17 20 8 32 8s22 9 22 26" />
      <rect x="5" y="30" width="11" height="17" rx="4" />
      <rect x="48" y="30" width="11" height="17" rx="4" />
      <path d="M17 36C17 23 23 15 32 15s15 8 15 21c0 10-6 16-15 16S17 46 17 36z" />
      <path
        d="M22 41c0-6 4-8 7-5l3 3 3-3c3-3 7-1 7 5 0 4-4 8-10 8s-10-4-10-8z"
        opacity="0.45"
      />
      <g className="hugo-penguin-eyes" fill="currentColor" stroke="none">
        <circle cx="26.5" cy="34" r="2" />
        <circle cx="37.5" cy="34" r="2" />
      </g>
      <path d="M22.5 29.5l6 2M41.5 29.5l-6 2" />
      <path d="M29.5 38.5h5l-2.5 3.5z" />
    </svg>
  );
}
