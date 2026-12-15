// Deve restare identica a supabase/functions/accesso/index.ts.
export function slugNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
}

export function emailDaSlug(slug: string): string {
  return `${slug}@ospiti.antinatale.app`
}
