export const tablet = import.meta.env.MODE === 'tablet'
export const storagePlace = tablet ? 'this app' : 'this browser'
