// The storyboard's controls by id. Most of them are buttons.
export const get = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T
export const input = (id: string) => get<HTMLInputElement>(id)
export const select = (id: string) => get<HTMLSelectElement>(id)
export const textarea = (id: string) => get<HTMLTextAreaElement>(id)
