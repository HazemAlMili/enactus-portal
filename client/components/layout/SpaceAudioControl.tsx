"use client";

import React, { useEffect, useState, useRef, useSyncExternalStore } from "react";
import { Volume2, Volume1, VolumeX } from "lucide-react";
import {
  getAudioPrefs,
  getServerAudioPrefs,
  subscribeAudioPrefs,
  setMasterVolume,
  toggleAudioMute,
  playClickSound,
} from "@/lib/sounds";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

/**
 * Fixed Bottom-Right Cosmic Glassmorphic Audio Controller (TASK-UI-SPACE-AUDIO-CTRL-01)
 * Persistent across Login, Welcome Splash, and all Portal routes.
 * Features:
 * - Master Mute/Unmute toggle (Volume2 / Volume1 / VolumeX)
 * - Smoothly expanding horizontal master volume slider (0%–100%)
 * - Orbitron percentage readout
 * - LocalStorage persistence & click-free Web Audio gain transition
 */
export default function SpaceAudioControl() {
  const prefs = useSyncExternalStore(
    subscribeAudioPrefs,
    getAudioPrefs,
    getServerAudioPrefs
  );
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [isExpanded, setIsExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const leaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear pending collapse timer on unmount
  useEffect(() => {
    return () => {
      if (leaveTimerRef.current) {
        clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }
    };
  }, []);

  // Handle outside click or tap to collapse expanded slider
  useEffect(() => {
    if (!isExpanded) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isExpanded]);

  if (!isClient) return null;

  const currentVolumePercent = prefs.isMuted ? 0 : Math.round(prefs.volume * 100);

  const handleIconClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      playClickSound();
    } catch {
      // Audio errors must never break UI
    }
    toggleAudioMute();
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value) / 100;
    setMasterVolume(newVol);
  };

  const handleMouseEnter = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    setIsExpanded(true);
  };

  const handleMouseLeave = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
    }
    leaveTimerRef.current = setTimeout(() => {
      leaveTimerRef.current = null;
      setIsExpanded(false);
    }, 450);
  };

  const handleContainerClick = () => {
    if (!isExpanded) {
      setIsExpanded(true);
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleContainerClick}
      className={cn(
        "fixed bottom-5 right-5 z-50 flex items-center transition-all duration-300 ease-out select-none cursor-pointer",
        "rounded-full bg-[#0B132B]/85 backdrop-blur-xl border border-[#FFBF10]/35 shadow-[0_0_30px_rgba(255,191,16,0.18)]",
        "hover:border-[#FFBF10]/60 hover:shadow-[0_0_35px_rgba(255,191,16,0.28)]",
        isExpanded ? "p-2 px-3.5 gap-3" : "p-2.5"
      )}
      role="region"
      aria-label="Cosmic Audio Controller"
    >
      {/* Specular top glow accent */}
      <div className="absolute top-0 left-1/4 right-1/4 h-[1px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none rounded-full" />

      {/* Mute/Unmute Toggle Button */}
      <button
        type="button"
        onClick={handleIconClick}
        aria-label={prefs.isMuted ? "Unmute audio" : "Mute audio"}
        title={prefs.isMuted ? "Unmute audio" : "Mute audio"}
        className={cn(
          "relative flex items-center justify-center w-8 h-8 rounded-full transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFBF10]",
          prefs.isMuted
            ? "text-rose-400 hover:text-rose-300"
            : "text-[#FFBF10] hover:text-[#FFE074]"
        )}
      >
        {prefs.isMuted || prefs.volume === 0 ? (
          <VolumeX className="w-5 h-5 drop-shadow-[0_0_8px_rgba(244,63,94,0.4)]" />
        ) : prefs.volume <= 0.5 ? (
          <Volume1 className="w-5 h-5 drop-shadow-[0_0_8px_rgba(255,191,16,0.5)]" />
        ) : (
          <Volume2 className="w-5 h-5 drop-shadow-[0_0_8px_rgba(255,191,16,0.5)]" />
        )}
      </button>

      {/* Expandable Slider & Percentage container */}
      <div
        className={cn(
          "flex items-center gap-2.5 overflow-hidden transition-all duration-300 ease-out",
          isExpanded ? "w-36 sm:w-40 opacity-100" : "w-0 opacity-0 pointer-events-none"
        )}
      >
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          value={currentVolumePercent}
          onChange={handleSliderChange}
          aria-label="Master audio volume"
          className="w-24 sm:w-28 h-1.5 bg-[#02040A] rounded-lg appearance-none cursor-pointer accent-[#FFBF10] focus:outline-none border border-[#FFBF10]/30"
        />
        <span className="font-orbitron text-[11px] font-bold text-[#FFBF10] tracking-wider min-w-[34px] text-right tabular-nums drop-shadow-[0_0_6px_rgba(255,191,16,0.4)]">
          {currentVolumePercent}%
        </span>
      </div>
    </div>
  );
}
