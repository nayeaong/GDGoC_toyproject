// 간단한 선 아이콘 (Figma 와이어프레임에 아이콘 자리만 있어서 임시로 그림)
import type { SVGProps } from 'react'

const base: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

export const PenIcon = () => (
  <svg {...base}>
    <path d="M4 20l4-1 11-11-3-3L5 16l-1 4z" />
  </svg>
)
export const EraserIcon = () => (
  <svg {...base}>
    <path d="M7 20h13M5 15l9-9 5 5-9 9H8z" />
  </svg>
)
export const UndoIcon = () => (
  <svg {...base}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h11a5 5 0 010 10h-3" />
  </svg>
)
export const TrashIcon = () => (
  <svg {...base}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </svg>
)
export const StarIcon = ({ filled = false }: { filled?: boolean }) => (
  <svg {...base} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z" />
  </svg>
)
export const UploadIcon = () => (
  <svg {...base}>
    <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
  </svg>
)
export const CameraIcon = () => (
  <svg {...base}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)
export const StrokeIcon = ({ size }: { size: number }) => (
  <svg {...base}>
    <line x1="5" y1="12" x2="19" y2="12" strokeWidth={size} />
  </svg>
)
export const CheckIcon = () => (
  <svg {...base} strokeWidth={2.5}>
    <circle cx="12" cy="12" r="10" />
    <path d="M7 12.5l3.5 3.5L17 9" />
  </svg>
)
export const AlertIcon = () => (
  <svg {...base} strokeWidth={2.5}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 7v6M12 16.5v.5" />
  </svg>
)
export const HandIcon = () => (
  <svg {...base}>
    <path d="M4 18c3-6 5-9 7-9s1 6 3 6 3-4 6-6" />
  </svg>
)
export const LogoutIcon = () => (
  <svg {...base}>
    <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />
  </svg>
)
export const RefreshIcon = () => (
  <svg {...base}>
    <path d="M20 12a8 8 0 11-2.3-5.7M20 4v5h-5" />
  </svg>
)
export const BackgroundIcon = () => (
  <svg {...base}>
    <rect x="4" y="3" width="16" height="18" />
    <path d="M4 9h16M4 15h16M10 3v18" />
  </svg>
)
export const SlidersIcon = () => (
  <svg {...base}>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </svg>
)
export const BackIcon = () => (
  <svg {...base}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
)
