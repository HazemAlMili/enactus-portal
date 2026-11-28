
"use client";
import { useEffect, useState } from "react";
import Image from 'next/image';
import { usePathname } from 'next/navigation';

interface Cloud { id: number; top: number; left: number; scale: number; opacity: number; duration: number; delay: number }

export default function CloudBackground() {
  const pathname = usePathname();
  const [clouds, setClouds] = useState<Cloud[]>([]);
  // Cosmic Space routes use SpaceBackground instead of pixel-art clouds
  const isCosmicRoute = pathname === '/' || pathname === '/dashboard' || pathname === '/dashboard/tasks' || pathname === '/dashboard/profile' || pathname === '/dashboard/change-password' || pathname === '/dashboard/leaderboard' || pathname === '/dashboard/hours' || pathname === '/dashboard/users' || pathname === '/dashboard/departments' || pathname === '/dashboard/admin/warnings' || pathname === '/dashboard/warnings';

  useEffect(() => {
    // If on cosmic routes, SpaceBackground handles the space environment
    if (isCosmicRoute) return;

    const frame = requestAnimationFrame(() => {
    // Generate random cloud data on the client side
    const cloudCount = 10;
    const generatedClouds = Array.from({ length: cloudCount }).map((_, i) => ({
      id: i,
      // Random starting vertical position (0% to 70% of screen height)
      top: Math.random() * 70,
      // Random starting horizontal position for initial render
      left: Math.random() * 100,
      // Random scale (0.5 to 1.5)
      scale: 0.5 + Math.random(),
      // Random opacity for depth/subtlety
      opacity: 0.2 + Math.random() * 0.3,
      // Random animation duration (30s to 90s)
      duration: 30 + Math.random() * 60,
      // Random animation delay to offset cycles
      delay: Math.random() * -50
    }));
    setClouds(generatedClouds);
    });
    return () => cancelAnimationFrame(frame);
  }, [isCosmicRoute]);

  // Don't render clouds on cosmic routes (Login & Overview)
  if (isCosmicRoute) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
      {clouds.map((cloud) => (
        <div
          key={cloud.id}
          className="absolute w-32 h-auto"
          style={{
            top: `${cloud.top}%`,
            left: `${cloud.left}%`,
            opacity: cloud.opacity,
            // Drifting animation
            animation: `floatRight ${cloud.duration}s linear infinite`,
            animationDelay: `${cloud.delay}s`,
          }}
        >
          <Image unoptimized loading="eager" width={128} height={128}
            src="/cloude.svg"
            alt=""
            className="w-full h-auto"
            style={{
              transform: `scale(${cloud.scale})`, // Keep scale separate
              height: 'auto',
            }}
          />
        </div>
      ))}
    </div>
  );
}
