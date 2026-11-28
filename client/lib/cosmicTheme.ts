/**
 * ENACTUS Portal — Approved Cosmic Space Design System Tokens
 *
 * Canonical source of truth derived from the approved LoginForm,
 * Reset Password, WelcomeScreen, SpaceBackground, and tailwind.config.ts.
 *
 * Scoped for Overview Dashboard (ENACTUS-PORTAL-UI-2026-11-28-01) and structured
 * for progressive adoption across Tasks, Identity, Leaderboard, Hours, Squad,
 * Departments, and Warnings in future independent tasks.
 */

export const COSMIC_COLORS = {
  /** Space & Navy Surface Hierarchy */
  obsidian: '#02040A',
  dark: '#030610',
  deep: '#070F26',
  navy: '#0F1E4A',
  royal: '#152C6E',

  /** Frosted Glass Panel Backgrounds */
  glassCard: 'rgba(11, 22, 56, 0.70)',
  glassCardSolid: 'rgba(11, 22, 56, 0.85)',
  glassDark: 'rgba(6, 11, 25, 0.90)',

  /** Brand Enactus Gold & Highlights */
  gold: '#FFBF10',
  goldLight: '#FFD043',
  goldBright: '#FFE074',

  /** Text Hierarchy */
  white: '#FFFFFF',
  silver: '#CBD5E1', // slate-300
  muted: '#94A3B8', // slate-400

  /** Borders & Glows */
  borderGold: 'rgba(255, 191, 16, 0.35)',
  borderGoldStrong: 'rgba(255, 191, 16, 0.60)',
  borderSubtle: 'rgba(255, 255, 255, 0.15)',
  glowGold: 'rgba(255, 191, 16, 0.25)',
  glowNavy: 'rgba(15, 30, 74, 0.95)',
} as const;

/**
 * Reusable Tailwind CSS class presets for Cosmic Space surfaces, typography,
 * badges, progress bars, and interactive states.
 */
export const COSMIC_CLASSES = {
  /** Frosted glassmorphic card surface matching LoginForm / ResetPassword */
  card: 'relative backdrop-blur-2xl bg-[#0B1638]/70 border border-[#FFBF10]/35 shadow-[0_0_60px_rgba(15,30,74,0.95),0_0_25px_rgba(255,191,16,0.14)] rounded-2xl overflow-hidden',

  /** Top 1.5px gold specular highlight bar inside glassmorphic cards */
  cardSpecular: 'absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#FFBF10]/70 to-transparent pointer-events-none',

  /** Frosted dark-navy sidebar surface */
  sidebar: 'backdrop-blur-2xl bg-[#0B1638]/75 border-r border-[#FFBF10]/25 shadow-[4px_0_32px_rgba(2,4,10,0.75)]',

  /** Typography presets (Orbitron) */
  brandWordmark: 'font-orbitron font-extrabold tracking-[0.25em] text-white uppercase drop-shadow-[0_0_24px_rgba(255,255,255,0.35)]',
  eyebrowGold: 'font-orbitron text-[11px] sm:text-xs tracking-[0.24em] text-[#FFBF10] font-bold uppercase drop-shadow-[0_0_10px_rgba(255,191,16,0.45)]',
  displayTitle: 'font-orbitron text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-[0.14em] text-white uppercase drop-shadow-[0_0_24px_rgba(255,255,255,0.28)]',
  cardHeadingGold: 'font-orbitron text-xl sm:text-2xl font-extrabold tracking-[0.18em] text-[#FFBF10] uppercase drop-shadow-[0_0_14px_rgba(255,191,16,0.38)]',
  labelMuted: 'font-orbitron text-[11px] sm:text-xs tracking-[0.18em] text-slate-300 uppercase font-medium',

  /** Badge / status pills */
  badgeGold: 'inline-flex items-center backdrop-blur-xl bg-[#0B1638]/75 border border-[#FFBF10]/45 shadow-[0_0_18px_rgba(255,191,16,0.16)] px-4 py-2 rounded-lg font-orbitron text-xs sm:text-sm font-bold tracking-[0.16em] text-[#FFBF10] uppercase',
  badgeNavy: 'inline-flex items-center backdrop-blur-xl bg-[#0B1638]/75 border border-blue-400/35 shadow-[0_0_18px_rgba(59,130,246,0.16)] px-4 py-2 rounded-lg font-orbitron text-xs sm:text-sm font-semibold tracking-[0.16em] text-slate-100 uppercase',

  /** Progress bar */
  progressTrack: 'h-3 w-full bg-[#02040A]/85 border border-white/15 rounded-full overflow-hidden relative shadow-[inset_0_1px_4px_rgba(0,0,0,0.8)]',
  progressFill: 'h-full bg-gradient-to-r from-[#FFBF10] via-[#FFD043] to-blue-400 rounded-full relative transition-all duration-1000 shadow-[0_0_16px_rgba(255,191,16,0.55)]',

  /** Sidebar navigation states */
  navActive: 'bg-[#0F1E4A]/90 hover:bg-[#0F1E4A] text-[#FFBF10] hover:text-[#FFBF10] border border-[#FFBF10] rounded-lg shadow-[0_0_18px_rgba(255,191,16,0.22)]',
  navInactive: 'text-slate-300/85 hover:text-[#FFBF10] hover:bg-[#0F1E4A]/75 hover:border-[#FFBF10]/55 hover:shadow-[0_0_14px_rgba(255,191,16,0.16)] border border-transparent rounded-lg',

  /** Destructive / Quit CTA */
  buttonDanger: 'w-full h-11 rounded-lg border border-red-500/45 bg-red-950/60 hover:bg-red-900/75 hover:border-red-400/70 hover:shadow-[0_0_20px_rgba(239,68,68,0.28)] active:scale-[0.99] text-red-200 hover:text-white font-orbitron font-bold tracking-[0.14em] text-xs uppercase transition-all duration-200 focus-visible:ring-1 focus-visible:ring-red-400 focus-visible:outline-none',
} as const;

