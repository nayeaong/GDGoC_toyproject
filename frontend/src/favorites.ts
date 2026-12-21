// 즐겨찾기한 문서 번호. 백엔드 API 가 없어서 이 브라우저에만 저장한다 (다른 기기와 공유 안 됨)
import { useCallback, useState } from 'react'

const KEY = 'spuksak-favorites'

function load(): number[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'number') : []
  } catch {
    return []
  }
}

export function useFavorites() {
  const [ids, setIds] = useState(load)

  const set = useCallback((id: number, on: boolean) => {
    const rest = load().filter((x) => x !== id) // 다른 탭에서 바꾼 것도 반영
    const next = on ? [...rest, id] : rest
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // 저장 못 해도 이 화면에서는 동작
    }
    setIds(next)
  }, [])

  return { has: (id: number) => ids.includes(id), set }
}
