"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState, useSyncExternalStore, useRef } from "react";
import SpaceBackground from "@/components/layout/SpaceBackground";

const subscribe = () => () => {};
const welcomeShown = () => sessionStorage.getItem("hasShownWelcome") !== null;

interface WelcomeScreenProps {
  onComplete?: () => void;
  useSharedBackground?: boolean;
}

const WelcomeScreen = ({ onComplete, useSharedBackground = false }: WelcomeScreenProps) => {
  const [isVisible, setIsVisible] = useState(true);
  const hasShownWelcome = useSyncExternalStore(
    subscribe,
    welcomeShown,
    () => true
  );
  const completed = useRef(false);

  useEffect(() => {
    const finish = () => {
      if (!completed.current) {
        completed.current = true;
        onComplete?.();
      }
    };
    // STRICT SESSION CHECK: only show on fresh entry
    if (hasShownWelcome) {
      finish();
      return;
    }

    // Show it and start the timer
    const timer = setTimeout(() => {
      setIsVisible(false);
      sessionStorage.setItem("hasShownWelcome", "true");
      finish();
    }, 1700);

    return () => clearTimeout(timer);
  }, [onComplete, hasShownWelcome]);

  return (
    <AnimatePresence>
      {!hasShownWelcome && isVisible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            y: -100,
            transition: { duration: 0.8, ease: "easeInOut" },
          }}
          className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden px-4 ${
            useSharedBackground
              ? "bg-transparent"
              : "bg-gradient-to-b from-[#02040A] via-[#070E24] to-[#0F1E4A]"
          }`}
        >
          {/* Reuse parent Cosmic Starfield when already mounted to avoid duplicate WebGL contexts */}
          {!useSharedBackground && <SpaceBackground />}

          {/* Subtle Golden & Deep-Navy Cosmic Radial Aura */}
          <div className="absolute inset-0 z-0 pointer-events-none">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] bg-[#FFBF10]/[0.08] blur-[130px] rounded-full animate-pulse" />
            <div className="absolute top-1/4 left-1/4 w-[320px] h-[320px] bg-blue-600/15 blur-[110px] rounded-full" />
          </div>

          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 20 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: 1, ease: "easeOut" },
            }}
            className="relative z-10 flex flex-col items-center gap-6"
          >
            {/* Recolored Enactus CIC - El Sheikh Zayed Logo (Enactus Gold Prism + White Wordmark) */}
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-0 bg-[#FFBF10]/10 blur-3xl rounded-full pointer-events-none" />
              <svg
                viewBox="0 0 500 230"
                role="img"
                aria-label="Enactus CIC - El Sheikh Zayed Logo"
                className="w-72 sm:w-88 md:w-[25rem] h-auto relative z-10 drop-shadow-[0_0_20px_rgba(255,191,16,0.32)]"
              >
                <defs>
                  <linearGradient id="prismMain" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFE074" />
                    <stop offset="50%" stopColor="#FFBF10" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                  <linearGradient id="prismFold" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#D97706" />
                    <stop offset="100%" stopColor="#92400E" />
                  </linearGradient>
                  <linearGradient id="prismWing" x1="100%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#FFBF10" />
                    <stop offset="100%" stopColor="#B45309" />
                  </linearGradient>
                </defs>

                {/* Gold Origami Frame Outline */}
                <path
                  d="M 88 24 L 184 118 L 146 118 L 88 164 L 30 110 L 88 110 Z"
                  fill="none"
                  stroke="#FFD043"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  opacity="0.95"
                />

                {/* Lower-Left Folded Wing */}
                <polygon
                  points="40,113 85,113 85,155"
                  fill="url(#prismWing)"
                />

                {/* Main Tall Upper-Right Prism */}
                <polygon
                  points="91,34 148,115 91,152"
                  fill="url(#prismMain)"
                />

                {/* Right-Edge Inner Facet Fold */}
                <polygon
                  points="132,92 174,115 138,115"
                  fill="url(#prismMain)"
                />
                <polygon
                  points="91,152 148,115 129,99"
                  fill="url(#prismFold)"
                  opacity="0.88"
                />

                {/* Crisp White "enactus" Wordmark */}
                <text
                  x="116"
                  y="168"
                  fill="#FFFFFF"
                  fontFamily="var(--font-inter), 'Segoe UI', Arial, sans-serif"
                  fontWeight="700"
                  fontSize="82"
                  letterSpacing="-3.5"
                >
                  enactus
                </text>

                {/* Gold "TM" Mark */}
                <text
                  x="412"
                  y="168"
                  fill="#FFBF10"
                  fontFamily="var(--font-orbitron), sans-serif"
                  fontWeight="700"
                  fontSize="11"
                  letterSpacing="0.5"
                >
                  TM
                </text>

                {/* Clearly Legible Enactus Gold Chapter Sub-Label */}
                <text
                  x="408"
                  y="196"
                  textAnchor="end"
                  fill="#FFBF10"
                  fontFamily="var(--font-orbitron), sans-serif"
                  fontWeight="700"
                  fontSize="14.5"
                  letterSpacing="2.8"
                >
                  CIC - EL SHEIKH ZAYED
                </text>
              </svg>
            </div>

            {/* Unified Orbitron Title */}
            <h1 className="font-orbitron text-2xl sm:text-4xl md:text-[42px] font-black text-center tracking-[0.18em] sm:tracking-[0.22em] text-white uppercase drop-shadow-[0_0_24px_rgba(255,191,16,0.28)]">
              WELCOME TO OUR SPACE
            </h1>

            {/* Signature Solid Enactus Gold Horizontal Divider */}
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: "4rem" }}
              transition={{ delay: 0.45, duration: 0.85 }}
              className="h-[3px] w-16 rounded-full bg-[#FFBF10] shadow-[0_0_16px_rgba(255,191,16,0.75)]"
            />

            {/* Cosmic Subtitle */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.9, duration: 0.9 }}
              className="font-orbitron text-slate-300 tracking-[0.22em] sm:tracking-[0.28em] text-[10px] sm:text-xs md:text-sm uppercase font-medium text-center"
            >
              Enacting Progress. Empowering Lives.
            </motion.p>
          </motion.div>

          {/* Subtle Cosmic Gold Edge Accents */}
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.4, ease: "easeInOut" }}
            className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none"
          />
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.4, ease: "easeInOut" }}
            className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/60 to-transparent pointer-events-none"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default WelcomeScreen;
