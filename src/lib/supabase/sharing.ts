import { cardsRepo, decksRepo } from '@/db/repositories'
import { requireSupabaseClient } from './client'

export interface SharedDeckPreview {
  shareId: string
  creator: string
  deck: { id: string; title: string; description: string; color: string; icon: string }
  cards: Array<{ front: string; back: string; tags: string[] }>
}

export interface DeckShareLink {
  id: string
  created_at: string
  revoked_at: string | null
}

export async function createDeckShare(deckId: string): Promise<{ id: string; token: string }> {
  const client = await requireSupabaseClient()
  const { data, error } = await client.rpc('create_deck_share', { p_deck_id: deckId })
  if (error) throw error
  if (!data || typeof data.token !== 'string' || typeof data.id !== 'string') {
    throw new Error('The server returned an invalid share link')
  }
  return { id: data.id, token: data.token }
}

export async function listDeckShareLinks(deckId: string): Promise<DeckShareLink[]> {
  const client = await requireSupabaseClient()
  const { data, error } = await client.from('deck_shares')
    .select('id,created_at,revoked_at')
    .eq('deck_id', deckId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as DeckShareLink[]
}

export async function revokeDeckShare(shareId: string): Promise<void> {
  const client = await requireSupabaseClient()
  const { error } = await client.rpc('revoke_deck_share', { p_share_id: shareId })
  if (error) throw error
}

export async function getSharedDeck(token: string): Promise<SharedDeckPreview | null> {
  const client = await requireSupabaseClient()
  const { data, error } = await client.rpc('get_shared_deck', { p_token: token })
  if (error) throw error
  if (!data || typeof data !== 'object' || !data.deck || !Array.isArray(data.cards)) return null
  return {
    shareId: String(data.shareId ?? ''),
    creator: typeof data.creator === 'string' ? data.creator : '',
    deck: {
      id: String(data.deck.id ?? ''),
      title: String(data.deck.title ?? 'Shared deck'),
      description: String(data.deck.description ?? ''),
      color: String(data.deck.color ?? '#647a70'),
      icon: String(data.deck.icon ?? 'layers'),
    },
    cards: data.cards.flatMap((card: unknown) => {
      if (!card || typeof card !== 'object') return []
      const value = card as Record<string, unknown>
      if (typeof value.front !== 'string' || typeof value.back !== 'string') return []
      return [{
        front: value.front,
        back: value.back,
        tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      }]
    }),
  }
}

export async function importSharedDeck(preview: SharedDeckPreview): Promise<{ id: string; alreadyImported: boolean }> {
  const localDecks = await decksRepo.all()
  const existing = localDecks.find((deck) => deck.sourceShareId === preview.shareId)
  if (existing) return { id: existing.id, alreadyImported: true }

  const deck = await decksRepo.create({
    title: preview.deck.title,
    description: preview.deck.description,
    color: preview.deck.color,
    icon: preview.deck.icon,
    sourceCreator: preview.creator || null,
    sourceShareId: preview.shareId,
  })
  await cardsRepo.createMany(preview.cards.map((card) => ({
    deckId: deck.id,
    front: card.front,
    back: card.back,
    tags: card.tags,
  })))
  return { id: deck.id, alreadyImported: false }
}
