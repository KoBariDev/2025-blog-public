export interface Picture {
	id: string
	uploadedAt: string
	description?: string
	image?: string
	images?: string[]
	/** 所属相册 id，缺省归入默认相册 */
	albumId?: string
}

export interface Album {
	id: string
	name: string
}

export const DEFAULT_ALBUM: Album = { id: 'default', name: '默认相册' }

/** list.json 旧格式是图片数组，新格式是 { albums, pictures }，两种都认 */
export function normalizeList(raw: unknown): { albums: Album[]; pictures: Picture[] } {
	if (Array.isArray(raw)) return { albums: [DEFAULT_ALBUM], pictures: raw as Picture[] }
	const data = raw as { albums?: Album[]; pictures?: Picture[] }
	const albums = data.albums?.length ? data.albums : [DEFAULT_ALBUM]
	if (!albums.some(a => a.id === DEFAULT_ALBUM.id)) albums.unshift(DEFAULT_ALBUM)
	return { albums, pictures: data.pictures ?? [] }
}

