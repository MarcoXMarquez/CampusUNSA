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
 * Appearance settings section featuring the live Liquid Glass preview pill and intensity slider.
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
        className="px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary"
      >
        {appearanceMessages.sectionTitle}
      </h2>

      <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
        <div className="flex items-baseline justify-between gap-3 px-3.5 pt-3.5">
          <b className="text-ios-callout font-semibold text-ink-primary">
            {appearanceMessages.liquidGlassTitle}
          </b>
          <span className="shrink-0 text-ios-footnote font-bold tabular-nums text-brand-action">
            <span>{intensity}%</span>
            <span> · </span>
            <span>{appearanceMessages.levelLabel(intensity)}</span>
          </span>
        </div>

        <div className="tu-glass-preview-stage mx-3.5 mt-3.5 mb-1 flex h-[84px] items-center justify-center rounded-[18px]">
          <span className="tu-glass-preview-pill rounded-full px-5 py-2.5 text-ios-footnote font-bold text-ink-primary">
            {appearanceMessages.previewLabel}
          </span>
        </div>

        <div className="px-3.5 pt-1.5 pb-3.5">
          <input
            type="range"
            aria-label={appearanceMessages.liquidGlassAria}
            min={0}
            max={100}
            step={1}
            value={intensity}
            onChange={(e) => handleIntensityChange(Number(e.target.value))}
            className="h-11 w-full cursor-pointer accent-brand-cta"
          />

          <div className="flex items-center justify-between text-ios-caption-1 text-ink-secondary">
            <span>{appearanceMessages.minLabel}</span>
            <span>{appearanceMessages.maxLabel}</span>
          </div>

          {intensity !== DEFAULT_LIQUID_GLASS_INTENSITY && (
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="min-h-11 cursor-pointer px-2 text-ios-footnote font-semibold text-brand-action hover:underline"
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
