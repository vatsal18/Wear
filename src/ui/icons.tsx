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
/** The rack. */
export const Hanger = () => <Mark><path d="M11.4 8.1a2.7 2.7 0 1 1 3.9 2.4c-.9.4-1.3.9-1.3 1.9L4.9 18.300c-1.300.9-.7 2.700.9 2.700h16.400c1.600 0 2.200-1.800.9-2.700L14 12.400" strokeWidth="3.300" /></Mark>
/** Two doors, ajar. */
export const Closet = () => <Mark><path d="M5.200 6.200v15.600l5.600-2.300V8.500ZM22.800 6.200v15.600l-5.600-2.300V8.500Z" fill="currentColor" strokeWidth="2.800" /></Mark>
export const Back = () => <Mark><path d="M8 8l12 12M20 8 8 20" /></Mark>
export const Out = () => <Mark><path d="M8.500 19.500 19 9M10.500 8.500H19.500V17.500" /></Mark>
export const Lens = () => <Mark><circle cx="12.500" cy="12.500" r="6.300" strokeWidth="3.600" /><path d="m18 18 4 4" /></Mark>
/** Plus that folds into a tick. */
export const Follow = ({ on }: { on: boolean }) => (
  <Mark><g className="fold" data-on={on}>
    <path className="fold-a" d="M14 6.500v15" /><path className="fold-b" d="M6.500 14h15" />
    <path className="fold-c" d="m7 14.500 4.700 4.700L21 9.500" pathLength="1" />
  </g></Mark>
)
