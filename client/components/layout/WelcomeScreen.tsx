"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState, useSyncExternalStore, useRef } from "react";
import Image from 'next/image';

const subscribe = () => () => {};
const welcomeShown = () => sessionStorage.getItem('hasShownWelcome') !== null;

interface WelcomeScreenProps {
  onComplete?: () => void;
}

const WelcomeScreen = ({ onComplete }: WelcomeScreenProps) => {
  const [isVisible, setIsVisible] = useState(true);
  const hasShownWelcome = useSyncExternalStore(subscribe, welcomeShown, () => true);
  const completed = useRef(false);

  useEffect(() => {
    const finish = () => {
      if (!completed.current) {
        completed.current = true;
        onComplete?.();
      }
    };
    // ⚡ STRICT SESSION CHECK: only show on fresh entry
    if (hasShownWelcome) {
      finish();
      return;
    }

    // Show it and start the timer
    const timer = setTimeout(() => {
      setIsVisible(false);
      sessionStorage.setItem("hasShownWelcome", "true");
      finish();
    }, 1700); // Reduced to 1 seconds for a faster transition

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
            transition: { duration: 0.8, ease: "easeInOut" } 
          }}
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-background overflow-hidden"
        >
          {/* Subtle animated background elements */}
          <div className="absolute inset-0 z-0">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-primary/20 blur-[120px] rounded-full animate-pulse" />
            <div className="absolute top-1/4 left-1/4 w-[300px] h-[300px] bg-secondary/10 blur-[100px] rounded-full" />
          </div>

          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ 
              opacity: 1, 
              scale: 1, 
              y: 0,
              transition: { duration: 1, ease: "easeOut" } 
            }}
            className="relative z-10 flex flex-col items-center gap-6"
          >
            {/* Actual Enactus Logo */}
            <div className="relative w-64 h-64 flex items-center justify-center">
              {/* Subtle glow behind logo */}
              <div className="absolute inset-0 bg-secondary/5 blur-2xl rounded-full" />
              <Image unoptimized loading="eager" width={256} height={256}
                src="/logo.png"  
                alt="Enactus Logo" 
                className="w-full h-full object-contain relative z-10 drop-shadow-[0_0_20px_rgba(255,204,0,0.4)]"
              />
            </div>

            <h1 className="text-3xl md:text-5xl font-black text-center tracking-[0.2em] relative">
              <motion.span
                initial={{ backgroundPosition: "0% 50%" }}
                animate={{ backgroundPosition: "100% 50%" }}
                transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                className="bg-gradient-to-r from-secondary via-white to-secondary bg-[length:200%_auto] bg-clip-text text-transparent drop-shadow-[0_0_10px_rgba(255,204,0,0.5)]"
              >
                WELCOME TO OUR PORTAL
              </motion.span>
            </h1>

            <motion.div
              initial={{ width: 0 }}
              animate={{ width: "100px" }}
              transition={{ delay: 0.5, duration: 1 }}
              className="h-1 bg-secondary shadow-[0_0_10px_rgba(255,204,0,0.8)]"
            />
            
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1, duration: 1 }}
              className="text-muted-foreground tracking-[0.3em] text-xs md:text-sm uppercase font-light"
            >
              Enacting Progress. Empowering Lives.
            </motion.p>
          </motion.div>

          {/* Luxury border accents */}
          <motion.div 
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.5, ease: "easeInOut" }}
            className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-secondary to-transparent" 
          />
          <motion.div 
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.5, ease: "easeInOut" }}
            className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-secondary to-transparent" 
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default WelcomeScreen;
