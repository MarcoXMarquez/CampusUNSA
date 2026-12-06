"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MUTE_STORAGE_KEY = "campusunsa_nav_muted";
const PREFERRED_LANGS = ["es-pe", "es-mx", "es-us", "es-es"] as const;

function readStoredMute(): boolean | null {
  try {
    const raw = localStorage.getItem(MUTE_STORAGE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // Storage unavailable in private mode or SSR.
  }
  return null;
}

function writeStoredMute(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_STORAGE_KEY, String(muted));
  } catch {
    // Ignore storage quota / security errors.
  }
}

export function selectSpanishVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  for (const preferred of PREFERRED_LANGS) {
    const exact = voices.find((v) => v.lang.toLowerCase() === preferred);
    if (exact) return exact;
  }
  return voices.find((v) => v.lang.toLowerCase().startsWith("es")) ?? null;
}

/**
 * Manages Spanish (es-PE) voice guidance via Web Speech Synthesis.
 * Persists mute state in localStorage and defaults to muted if no Spanish voice is available.
 */
export function useSpeech() {
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const [hasSpanishVoice, setHasSpanishVoice] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => readStoredMute() ?? false);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setHasSpanishVoice(false);
      if (readStoredMute() === null) {
        setMuted(true);
      }
      return;
    }

    const synth = window.speechSynthesis;
    const refreshVoices = () => {
      const voices = synth.getVoices?.() ?? [];
      const best = selectSpanishVoice(voices);
      voiceRef.current = best;
      const available = best !== null;
      setHasSpanishVoice(available);
      if (!available && readStoredMute() === null) {
        setMuted(true);
      }
    };

    refreshVoices();
    synth.addEventListener?.("voiceschanged", refreshVoices);
    return () => {
      synth.removeEventListener?.("voiceschanged", refreshVoices);
    };
  }, []);

  const cancel = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancellation errors on browsers without active speech.
    }
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (muted || !text.trim()) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = voiceRef.current?.lang ?? "es-PE";
        if (voiceRef.current) {
          utterance.voice = voiceRef.current;
        }
        utterance.rate = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Speech synthesis blocked or unsupported.
      }
    },
    [muted],
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      writeStoredMute(next);
      if (next) {
        cancel();
      }
      return next;
    });
  }, [cancel]);

  return { muted, hasSpanishVoice, speak, cancel, toggleMute };
}
