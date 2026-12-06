"use client";

import React, { useEffect, useState } from "react";
import {
  applyLiquidGlassIntensity,
  DEFAULT_LIQUID_GLASS_INTENSITY,
  loadLiquidGlassIntensity,
  resetLiquidGlassIntensity,
} from "@/lib/liquid-glass-tuning";
import { appearanceMessages } from "@/lib/messages/appearance-messages";

/**
 * Appearance settings section featuring the Apple-style Liquid Glass intensity slider.
 */
export function AppearanceSettingsSection(): React.JSX.Element {
  const [intensity, setIntensity] = useState<number>(
    DEFAULT_LIQUID_GLASS_INTENSITY
  );

  useEffect(() => {
    const saved = loadLiquidGlassIntensity();
    setIntensity(saved);
    if (saved !== DEFAULT_LIQUID_GLASS_INTENSITY) {
      applyLiquidGlassIntensity(saved, false);
    }
  }, []);

  const handleIntensityChange = (nextValue: number) => {
    setIntensity(nextValue);
    applyLiquidGlassIntensity(nextValue, true);
  };

  const handleReset = () => {
    setIntensity(DEFAULT_LIQUID_GLASS_INTENSITY);
    resetLiquidGlassIntensity();
  };

  return (
    <section aria-labelledby="tu-appearance-section-title" className="space-y-2">
      <h2
        id="tu-appearance-section-title"
        className="px-1 text-ios-footnote font-bold uppercase tracking-wide text-ink-secondary"
      >
        {appearanceMessages.sectionTitle}
      </h2>
      <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
        <div className="space-y-2.5 px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-ios-callout font-medium text-ink-primary">
                {appearanceMessages.liquidGlassTitle}
              </p>
              <p className="text-ios-footnote text-ink-secondary">
                {appearanceMessages.liquidGlassDescription}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <span className="text-ios-subhead font-semibold tabular-nums text-brand-action">
                {intensity}%
              </span>
              <p className="text-ios-caption-2 text-ink-secondary">
                {appearanceMessages.levelLabel(intensity)}
              </p>
            </div>
          </div>

          <input
            type="range"
            aria-label={appearanceMessages.liquidGlassAria}
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={(e) => handleIntensityChange(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer rounded-full bg-surface-inset accent-brand-action"
          />

          <div className="flex items-center justify-between text-ios-caption-2 text-ink-secondary">
            <span>{appearanceMessages.minLabel}</span>
            <span>{appearanceMessages.midLabel} (50%)</span>
            <span>{appearanceMessages.maxLabel}</span>
          </div>

          {intensity !== DEFAULT_LIQUID_GLASS_INTENSITY && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-11 cursor-pointer px-2 text-ios-footnote font-medium text-brand-action hover:underline"
              >
                {appearanceMessages.resetAction}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
