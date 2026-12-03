declare const process: { readonly env: { readonly NODE_ENV?: string } } | undefined

export const isTest = typeof process !== 'undefined' && process.env.NODE_ENV === 'test'
