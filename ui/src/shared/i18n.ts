export const fr = (navigator.language || '').toLowerCase().startsWith('fr')
export const lang = fr ? 'fr' : 'en'
export const L = <T>(f: T, e: T): T => (fr ? f : e)
