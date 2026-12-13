import logoEnglish from '../assets/logo-seuksak.svg'
import logoKorean from '../assets/logo-suksak.svg'

/** Figma logotype_english (222 x 55) */
export function LogoEnglish({ width = 222 }: { width?: number }) {
  return <img src={logoEnglish} width={width} height={(width * 55) / 222} alt="SeukSak" />
}

/** Figma logotype_korean (168 x 108) */
export function LogoKorean({ width = 168 }: { width?: number }) {
  return <img src={logoKorean} width={width} height={(width * 107.744) / 167.977} alt="슥삭" />
}
