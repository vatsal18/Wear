import type { ReactNode } from 'react'

/** House set: one fat, soft stroke, as if each mark had been pumped up. */
const Mark = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 28 28" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="4.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

/** A boxy top, solid. */
export const Fit = () => <Mark><path d="M9.6 6.4 5 9.4l1.9 4 2.2-.9v9.1h9.8v-9.1l2.2.9 1.9-4-4.6-3c-1.4 1.8-7.4 1.8-8.8 0Z" fill="currentColor" strokeWidth="3" /></Mark>
/** Names, stacked. */
export const Names = () => <Mark><path d="M5.5 7.5h17M5.5 14h10.5M5.5 20.5h14" /></Mark>
/** The rack: a bare hanger, or one with something on it. */
export const Hanger = ({ on = false }: { on?: boolean }) => (
  <Mark><g className="hang" data-on={on}>
    <path className="hang-a" d="M11.4 8.1a2.7 2.7 0 1 1 3.9 2.4c-.9.4-1.3.9-1.3 1.9L4.9 18.3c-1.3.9-.7 2.7.9 2.7h16.4c1.6 0 2.2-1.8.9-2.7L14 12.4" strokeWidth="3.3" />
    <path className="hang-b" d="M12 5.4a2.1 2.1 0 1 1 3 1.900c-.7.3-1 .8-1 1.500v2" strokeWidth="2.4" />
    <path className="hang-c" d="m14 10.8-4.6 1.600L2.9 17l2.8 4 3.3-1.900V25.400h10V19.100l3.3 1.9 2.8-4-6.5-4.600Z" fill="currentColor" strokeWidth="1.8" />
  </g></Mark>
)
/** Two doors, ajar. */
export const Closet = () => <Mark><path d="M5.2 6.200v15.600l5.6-2.300V8.500ZM22.8 6.200v15.600l-5.6-2.300V8.500Z" fill="currentColor" strokeWidth="2.8" /></Mark>
/** A dress form on its stand. */
export const Form = () => <Mark><path d="M12 3.800h4l.6 2.400 4.700 1.700-2.400 5.300 2 5H7.100l2-5-2.400-5.300 4.700-1.700Z" fill="currentColor" strokeWidth="1.900" /><path d="M14 18.500v5M9.800 24.200h8.400" strokeWidth="2.700" /></Mark>
/** A whirl, wide at the top. */
export const Swirl = () => <Mark><path d="M22.500 7.200C19 4 6.500 4.300 6 8.200c-.4 3.600 13.500 3.900 15 1.600M9 14.600c1.500 2.400 9.500 2 10-.6M12.300 19.400c1 1.700 4.600 1.300 4.700-.5M14.600 23.600h.1" strokeWidth="3.300" /></Mark>
export const Shuffle = () => <Mark><path d="M4.500 9h3.200c4.800 0 6.200 10 11 10h4M4.500 19h3.200c1.700 0 3-1.300 4-3M16 11.600C16.900 10.100 17.900 9 18.700 9h4" strokeWidth="3.400" /><path d="m20.300 5.800 3.300 3.200-3.300 3.200M20.300 15.800l3.300 3.200-3.300 3.200" strokeWidth="3" /></Mark>
/** Up and out of the tray. */
export const Send = () => <Mark><path d="M14 16V5.500M9.300 9.600 14 5l4.700 4.600M6 15.500v5c0 1.200.8 2 2 2h12c1.200 0 2-.8 2-2v-5" strokeWidth="3.600" /></Mark>
export const Back = () => <Mark><path d="M8 8l12 12M20 8 8 20" /></Mark>
export const Out = () => <Mark><path d="M8.5 19.5 19 9M10.5 8.500H19.500V17.5" /></Mark>
export const Lens = () => <Mark><circle cx="12.5" cy="12.5" r="6.3" strokeWidth="3.6" /><path d="m18 18 4 4" /></Mark>
/** Plus that folds into a tick. */
export const Follow = ({ on }: { on: boolean }) => (
  <Mark><g className="fold" data-on={on}>
    <path className="fold-a" d="M14 6.500v15" /><path className="fold-b" d="M6.5 14h15" />
    <path className="fold-c" d="m7 14.5 4.7 4.700L21 9.5" pathLength="1" />
  </g></Mark>
)
