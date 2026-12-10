import logoEnglish from '../assets/logo-spuksak.svg'
import logoKorean from '../assets/logo-suksak.svg'

/** Figma logotype_english (339 x 84) */
export function LogoEnglish({ width = 222 }: { width?: number }) {
  return <img src={logoEnglish} width={width} height={(width * 83.9593) / 338.891} alt="SpukSak" />
}

/** Figma logotype_korean (168 x 108) */
export function LogoKorean({ width = 168 }: { width?: number }) {
  return <img src={logoKorean} width={width} height={(width * 107.744) / 167.977} alt="숙삭" />
}
