'use client'

import { create } from 'zustand'
import type { AppleMusicPlaylist, AppleMusicSong } from '@/components/music/lrc'
import { useConfigStore } from '@/stores/config-store'

/**
 * 全局音乐引擎（单例）。
 * 引擎与 audio 挂在模块级 + window.globalMusicPlayer 上，由 Layout 初始化一次，
 * 因此在站内任意页面间切换都不会中断播放；/music 页面和右下角音乐卡只是它的视图。
 * 状态持久化到 localStorage，刷新后恢复歌单/歌曲/进度（恢复为暂停待播，避开浏览器自动播放限制）。
 */

const DEFAULT_API = 'https://music.kobari.de5.net/api'
const apiBase = () => useConfigStore.getState().siteContent.music?.api?.trim() || DEFAULT_API
export const DEFAULT_PLAYLIST_ID = 'all'
const STORAGE_KEY = 'kobari-music-state-v1'

const DEFAULT_PLAYLISTS: AppleMusicPlaylist[] = [
	{ id: 'all', name: '全部音乐' },
	{ id: '10116198879', name: '我的喜欢' },
	{ id: '7039749142', name: '周杰伦', server: 'tencent' },
	{ id: '7559655733', name: '王力宏', server: 'tencent' },
	{ id: '17966019560', name: '告五人' },
	{ id: '18378675150', name: '邓紫棋' },
	{ id: '17957136689', name: '林俊杰' },
	{ id: '17959800111', name: '宇多田光' },
	{ id: '17957661244', name: '孙燕姿' },
	{ id: '17957179525', name: 'LiSA' },
	{ id: '17965996101', name: '陈奕迅' },
	{ id: '17965997027', name: '薛之谦' },
	{ id: '17966068374', name: '李荣浩' },
	{ id: '17966003938', name: '毛不易' },
	{ id: '18057106567', name: '汪苏泷' },
	{ id: '18056988299', name: '许嵩' }
]

/** 歌单配置来自站点配置（config-dialog 音乐配置），无配置时用默认值；全部音乐为虚拟合并项 */
export function getPlaylists(): AppleMusicPlaylist[] {
	const raw = useConfigStore.getState().siteContent.music?.playlists
	// 配置里明确是空数组 = 用户删光了歌单，不能回退默认歌单把删掉的又变回来；
	// 只有完全没配过（undefined）才用默认值
	if (!raw) return DEFAULT_PLAYLISTS
	const configured = raw.filter(p => p.id && p.name)
	return [{ id: 'all', name: '全部音乐' }, ...configured.map(p => ({ ...p, server: p.server === 'tencent' ? ('tencent' as const) : ('netease' as const) }))]
}
export const PLAYLISTS = DEFAULT_PLAYLISTS

/** 音乐配置指纹：API 地址 + 歌单 id/来源/顺序，变化即触发同步（改名不算） */
function musicConfigSignature(): string {
	return [apiBase(), ...getPlaylists().filter(pl => pl.id !== 'all').map(pl => `${pl.id}:${pl.server ?? 'netease'}`)].join('\n')
}

export type RepeatMode = 'all' | 'one' | 'off'

/** 与全屏播放器 AppleMusicPlayer 约定的引擎接口（照搬自 RyuChan） */
export interface MusicEngine {
	playlist: AppleMusicSong[]
	currentIndex: number
	isPlaying: boolean
	isShuffle: boolean
	repeatMode: RepeatMode
	activePlaylistId?: string
	audio: HTMLAudioElement
	loadSong: (index: number, autoPlay?: boolean) => void
	togglePlay: () => void
	prevSong: () => void
	nextSong: (auto?: boolean) => void
	toggleShuffle: () => void
	toggleRepeat: () => void
	reorderPlaylist: (fromIndex: number, toIndex: number) => void
}

interface MusicStore {
	/** 当前播放队列（引擎 playlist） */
	list: AppleMusicSong[]
	/** 浏览中的歌单列表：切歌单只换这里，不打断播放；点歌后才成为播放队列 */
	browseList: AppleMusicSong[]
	browsePlaylistId: string
	counts: Record<string, number>
	/** 当前播放队列所属歌单 id */
	playlistId: string
	current: number
	playing: boolean
	shuffle: boolean
	repeat: RepeatMode
	time: number
	duration: number
	volume: number
	ready: boolean
}

export const useMusicStore = create<MusicStore>(() => ({
	list: [],
	browseList: [],
	browsePlaylistId: DEFAULT_PLAYLIST_ID,
	counts: {},
	playlistId: DEFAULT_PLAYLIST_ID,
	current: 0,
	playing: false,
	shuffle: false,
	repeat: 'all',
	time: 0,
	duration: 0,
	volume: 1,
	ready: false
}))

type ApiSong = { title: string; author: string; pic: string; url: string; lrc: string; songmid?: string }

async function fetchSongs(type: 'playlist' | 'search', id: string, server: 'netease' | 'tencent' = 'netease'): Promise<AppleMusicSong[]> {
	const res = await fetch(`${apiBase()}?server=${server}&type=${type}&id=${encodeURIComponent(id)}`)
	if (!res.ok) throw new Error(String(res.status))
	const data = (await res.json()) as ApiSong[]
	if (!Array.isArray(data)) return []
	return data.map(s => ({
		title: s.title,
		artist: s.author,
		cover: s.pic?.replace(/^http:\/\//, 'https://') ?? '',
		// QQ 占位 url 内嵌 authst，不保留；有 songmid 时播放前现取
		url: s.songmid ? '' : s.url,
		lrc: s.lrc,
		...(s.songmid ? { songmid: s.songmid } : {})
	}))
}


/**
 * QQ 音乐歌曲 url 是 Meting 的占位格式：
 * @qq_get_url_from_json@callback@callback@https://u.y.qq.com/cgi-bin/musicu.fcg?...
 * 播放前需请求该地址（u.y.qq.com 无 CORS 头，只能走 JSONP script 标签，
 * 第二段即 callback 参数名），取 req_0.data.sip[0] + midurlinfo[0].purl 拼真实音频地址。
 * 网易云直链不以 @ 开头，原样返回。
 */
const resolvedUrlCache = new Map<string, string>()

async function resolveSongUrl(song: AppleMusicSong): Promise<string> {
	let rawUrl = song.url
	if (!rawUrl && song.songmid) {
		const res = await fetch(`${apiBase()}?server=tencent&type=url&id=${encodeURIComponent(song.songmid)}`)
		if (!res.ok) throw new Error(String(res.status))
		rawUrl = (await res.text()).trim()
	}
	if (!rawUrl) throw new Error('无可用播放地址')
	if (!rawUrl.startsWith('@')) return rawUrl
	const cached = resolvedUrlCache.get(rawUrl)
	if (cached) return Promise.resolve(cached)
	const match = rawUrl.match(/^@([^@]+)@([^@]+)@([^@]+)@([\s\S]+)$/)
	if (!match) return Promise.reject(new Error('无法识别的歌曲地址'))
	const [, , callbackParam, , jsonpUrl] = match
	return new Promise((resolve, reject) => {
		const cbName = `__qqMusicCb${Date.now()}_${Math.floor(Math.random() * 1e6)}`
		const script = document.createElement('script')
		const timer = setTimeout(() => cleanup(new Error('QQ 音乐地址解析超时')), 10000)
		const cleanup = (err?: Error, url?: string) => {
			clearTimeout(timer)
			script.remove()
			delete (window as unknown as Record<string, unknown>)[cbName]
			if (err) reject(err)
			else resolve(url!)
		}
		;(window as unknown as Record<string, unknown>)[cbName] = (data: unknown) => {
			const req = (data as { req_0?: { data?: { sip?: string[]; midurlinfo?: { purl?: string }[] } } })?.req_0?.data
			const sip = req?.sip?.find(Boolean)
			const purl = req?.midurlinfo?.[0]?.purl
			if (!sip || !purl) return cleanup(new Error('QQ 音乐无可用播放地址（可能无版权）'))
			const url = sip.replace(/^http:\/\//, 'https://') + purl
			resolvedUrlCache.set(rawUrl, url)
			cleanup(undefined, url)
		}
		script.onerror = () => cleanup(new Error('QQ 音乐地址解析失败'))
		script.src = `${jsonpUrl}${jsonpUrl.includes('?') ? '&' : '?'}${callbackParam}=${cbName}`
		document.head.appendChild(script)
	})
}

function emit(name: string) {
	window.dispatchEvent(new Event(name))
}

interface PersistedState {
	playlistId: string
	currentIndex: number
	/** 当前歌曲标识：歌单顺序变化（新增歌曲等）后按它定位，不只靠 index */
	songKey?: string
	time: number
	duration?: number
	volume: number
	shuffle: boolean
	repeat: RepeatMode
	/** 搜索结果歌单无法按 id 重拉，存一份快照 */
	searchList?: AppleMusicSong[]
}

let engine: MusicEngine | null = null
const cache: Record<string, AppleMusicSong[]> = {}
let pendingSeek: number | null = null
let pendingSeekIndex = -1
/**
 * audio.src / currentTime 实际属于哪一首（队列 index）。
 * 切歌后新歌地址解析完成前 currentTime 还是旧歌的，persist 不能把旧进度记到新歌头上；
 * 恢复时 loadSong 也不能把存好的进度覆写成 0。
 */
let audioSongIndex = -1
let lastPersistAt = 0

function persist(force = false) {
	if (!engine) return
	const now = Date.now()
	if (!force && now - lastPersistAt < 2000) return
	lastPersistAt = now
	try {
		const cur = engine.playlist[engine.currentIndex]
		const audioIsCurrent = audioSongIndex === engine.currentIndex
		const state: PersistedState = {
			playlistId: engine.activePlaylistId ?? DEFAULT_PLAYLIST_ID,
			currentIndex: engine.currentIndex,
			...(cur ? { songKey: songKey(cur) } : {}),
			// 恢复 seek 还没落到 audio 上时保留待恢复进度，不覆写成 0
			time: pendingSeek !== null && pendingSeekIndex === engine.currentIndex ? pendingSeek : audioIsCurrent ? engine.audio.currentTime || 0 : 0,
			...(audioIsCurrent && Number.isFinite(engine.audio.duration) && engine.audio.duration > 0 ? { duration: engine.audio.duration } : {}),
			volume: engine.audio.volume,
			shuffle: engine.isShuffle,
			repeat: engine.repeatMode,
			...(engine.activePlaylistId === 'search' ? { searchList: engine.playlist } : {})
		}
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
	} catch {
		/* localStorage 不可用时忽略 */
	}
}

function readPersisted(): PersistedState | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY)
		return raw ? (JSON.parse(raw) as PersistedState) : null
	} catch {
		return null
	}
}

function syncStore() {
	if (!engine) return
	useMusicStore.setState({
		list: engine.playlist,
		playlistId: engine.activePlaylistId ?? DEFAULT_PLAYLIST_ID,
		current: engine.currentIndex,
		playing: !engine.audio.paused,
		shuffle: engine.isShuffle,
		repeat: engine.repeatMode,
		volume: engine.audio.volume
	})
}

function setPlaylist(songs: AppleMusicSong[], id: string, startIndex = 0, autoPlay = false) {
	if (!engine) return
	// 同一歌单且正在播放同一首：只更新列表引用，不重新 loadSong，避免进 /music 时重播
	const cur = engine.playlist[engine.currentIndex]
	const samePlaying = engine.activePlaylistId === id && cur && !engine.audio.paused && songs[startIndex] && songKey(songs[startIndex]) === songKey(cur)
	engine.playlist = songs
	engine.activePlaylistId = id
	useMusicStore.setState({ browseList: songs, browsePlaylistId: id })
	engine.currentIndex = Math.min(Math.max(startIndex, 0), Math.max(songs.length - 1, 0))
	if (songs.length > 0 && !samePlaying) engine.loadSong(engine.currentIndex, autoPlay)
	syncStore()
	emit('ryuchan:music:playlistchange')
	emit('ryuchan:music:songchange')
	persist(true)
}

const songKey = (s: AppleMusicSong) => `${s.title}|${s.artist}`

/** 从静态快照 public/music.json 预填缓存，页面秒开；失败不影响 API 路径 */
async function loadStaticSnapshot(): Promise<boolean> {
	try {
		const res = await fetch('/music.json')
		if (!res.ok) return false
		const data = (await res.json()) as { playlists?: Record<string, AppleMusicSong[]> }
		if (!data.playlists) return false
		for (const pl of getPlaylists()) {
			if (pl.id === 'all') continue
			const songs = data.playlists[pl.id]
			if (songs?.length && !cache[pl.id]) {
				cache[pl.id] = songs
				useMusicStore.setState(s => ({ counts: { ...s.counts, [pl.id]: songs.length } }))
			}
		}
		// 快照填完后按配置顺序重建全部音乐：新歌单可能已先从 API 进缓存，
		// 不能因为 cache['all'] 已存在就保留没有它的旧合并结果
		syncAllFromCache()
		return true
	} catch {
		return false
	}
}

function mergeAll(): AppleMusicSong[] {
	const seen = new Set<string>()
	const merged: AppleMusicSong[] = []
	for (const pl of getPlaylists()) {
		if (pl.id === 'all') continue
		for (const song of cache[pl.id] ?? []) {
			if (!seen.has(songKey(song))) {
				seen.add(songKey(song))
				merged.push(song)
			}
		}
	}
	return merged
}

/** 把一份新列表写入缓存/计数/浏览列表；正是播放队列时按 title|artist 保持当前歌曲位置，不打断播放 */
function applyFreshList(id: string, fresh: AppleMusicSong[]) {
	if (!engine) return
	cache[id] = fresh
	useMusicStore.setState(s => ({
		counts: { ...s.counts, [id]: fresh.length },
		...(s.browsePlaylistId === id ? { browseList: fresh } : {})
	}))
	if (engine.activePlaylistId === id) {
		const cur = engine.playlist[engine.currentIndex]
		const idx = cur ? fresh.findIndex(s => songKey(s) === songKey(cur)) : -1
		engine.playlist = fresh
		engine.currentIndex = idx >= 0 ? idx : Math.min(engine.currentIndex, Math.max(fresh.length - 1, 0))
		if (idx >= 0) {
			if (audioSongIndex >= 0) audioSongIndex = idx
			if (pendingSeek !== null) pendingSeekIndex = idx
		} else if (cur) {
			// 当前歌被删：audio 还在播它，但进度不能记到顶替上来的歌头上
			audioSongIndex = -2
			pendingSeek = null
			pendingSeekIndex = -1
		}
		syncStore()
		emit('ryuchan:music:playlistchange')
		persist(true)
	}
}

const sameList = (a: AppleMusicSong[], b: AppleMusicSong[]) =>
	a.length === b.length &&
	a.every((s, i) => songKey(s) === songKey(b[i]) && s.url === b[i].url && s.cover === b[i].cover && s.lrc === b[i].lrc && s.songmid === b[i].songmid)

/** 每个歌单最近一次成功从 API 拉取的时间，防重复请求打爆自建 API 的限流 */
const lastFetchAt: Record<string, number> = {}

/**
 * 清掉已从配置删除的歌单的缓存/计数：不清理的话删掉的歌单的歌会残留在
 * 全部音乐里，之后同 id 重新添加还会先展示旧缓存。
 * 正在浏览的歌单被删则切回全部音乐；正在播放的队列不打断，播完自然按新列表走。
 */
function pruneRemovedPlaylists() {
	const ids = new Set(getPlaylists().map(pl => pl.id))
	let pruned = false
	for (const id of Object.keys(cache)) {
		if (id !== 'all' && id !== 'search' && !ids.has(id)) {
			delete cache[id]
			delete lastFetchAt[id]
			pruned = true
		}
	}
	const { counts, browsePlaylistId } = useMusicStore.getState()
	const staleCounts = Object.keys(counts).filter(id => id !== 'all' && id !== 'search' && !ids.has(id))
	if (pruned || staleCounts.length) {
		const nextCounts = { ...counts }
		for (const id of staleCounts) delete nextCounts[id]
		useMusicStore.setState({ counts: nextCounts })
	}
	if (browsePlaylistId !== 'all' && browsePlaylistId !== 'search' && !ids.has(browsePlaylistId)) {
		useMusicStore.setState({ browsePlaylistId: 'all', browseList: cache['all'] ?? [] })
	}
}

/**
 * 按配置歌单顺序用缓存重建「全部音乐」：新歌单的歌落在它配置位置的段里，
 * 不能保留旧合并顺序把新歌沉底，也不能因为合并被跳过而一直缺歌；
 * 删除歌单/歌曲同样靠这次重建同步出去，不能把旧列表的歌保留回来。
 * 唯一例外：还有歌单没进缓存且重建结果为空时先保留旧列表，避免加载中途闪空。
 */
function syncAllFromCache() {
	pruneRemovedPlaylists()
	const merged = mergeAll()
	const old = cache['all'] ?? []
	const hasUncached = getPlaylists().some(pl => pl.id !== 'all' && !cache[pl.id])
	if (!merged.length && hasUncached && old.length) return
	if (!sameList(merged, old)) applyFreshList('all', merged)
	else if (cache['all'] === undefined) applyFreshList('all', merged)
}

/**
 * 后台刷新一个歌单：检测到变化（新增/删除/字段变化）才更新缓存；
 * 若正是当前播放列表，增量合并并按 title|artist 保持当前歌曲位置，不打断播放。
 */
async function refreshPlaylist(id: string, force = false) {
	if (!engine) return
	if (id === 'all') {
		// 全部音乐没有自己的 API：逐个歌单拉新再重建。
		// 旧实现走缓存拼装，点开全部音乐永远拉不到歌单里新增/删除的歌
		for (const pl of getPlaylists()) {
			if (pl.id !== 'all') await refreshPlaylist(pl.id, force)
		}
		syncAllFromCache()
		return
	}
	// 已缓存且刚拉过就跳过 API（显式点开歌单时放宽到 10 秒），但合并不能跳过：
	// 歌单可能已在缓存里（如先点开新歌单），而全部音乐还是没有它的旧合并结果
	const cooldown = force ? 10_000 : 60_000
	if (cache[id] && Date.now() - (lastFetchAt[id] ?? 0) < cooldown) {
		syncAllFromCache()
		return
	}
	try {
		const fresh = await fetchSongs('playlist', id, getPlaylists().find(p => p.id === id)?.server)
		lastFetchAt[id] = Date.now()
		// 空歌单也要落缓存/计数，否则每次刷新都当没缓存重试、计数一直是省略号
		if (cache[id] === undefined || !sameList(fresh, cache[id])) applyFreshList(id, fresh)
		syncAllFromCache()
	} catch {
		/* API 不可用时保留静态快照 */
	}
}

let libraryRefreshing = false
let libraryRefreshQueued = false
let libraryRefreshAt = 0

/**
 * 后台逐个调 API 刷新全部歌单（单线程顺序拉，不打断播放）。
 * 引擎是单例，配置里新增加的歌单不会自己进缓存：打开音乐页时调用本函数，
 * 没缓存的歌单立即拉取并合并进全部音乐；整轮刷新 60 秒冷却防重复请求。
 */
export async function refreshMusicLibrary() {
	initMusicEngine()
	if (!engine) return
	if (libraryRefreshing) {
		libraryRefreshQueued = true
		return
	}
	libraryRefreshing = true
	try {
		do {
			libraryRefreshQueued = false
			// 新增歌单没缓存立即拉；删除歌单先清理，全部音乐随即同步
			pruneRemovedPlaylists()
			const missing = getPlaylists().filter(pl => pl.id !== 'all' && !cache[pl.id])
			for (const pl of missing) await refreshPlaylist(pl.id, true)
			// 冷却只省整轮 API 请求，不省合并：顺序更改/删除每次都按配置重建
			syncAllFromCache()
			if (Date.now() - libraryRefreshAt < 60_000) continue
			libraryRefreshAt = Date.now()
			for (const pl of getPlaylists()) {
				if (pl.id !== 'all') await refreshPlaylist(pl.id)
			}
			syncAllFromCache()
		} while (libraryRefreshQueued)
	} finally {
		libraryRefreshing = false
	}
}

async function fetchPlaylistSongs(id: string): Promise<AppleMusicSong[]> {
	if (id !== 'all') return fetchSongs('playlist', id, getPlaylists().find(p => p.id === id)?.server)
	const seen = new Set<string>()
	const merged: AppleMusicSong[] = []
	for (const pl of getPlaylists()) {
		if (pl.id === 'all') continue
		let songs = cache[pl.id]
		if (!songs) {
			songs = await fetchSongs('playlist', pl.id, pl.server)
			lastFetchAt[pl.id] = Date.now()
			// 走 applyFreshList：正浏览/播放这个歌单时列表和队列一并同步
			if (engine) applyFreshList(pl.id, songs)
			else {
				cache[pl.id] = songs
				useMusicStore.setState(s => ({ counts: { ...s.counts, [pl.id]: songs.length } }))
			}
		}
		for (const song of songs) {
			const key = `${song.title}|${song.artist}`
			if (!seen.has(key)) {
				seen.add(key)
				merged.push(song)
			}
		}
	}
	return merged
}

/** 切换浏览歌单：只换列表展示，不切歌、不自动播放，正在播放的继续播 */
export async function browsePlaylist(id: string) {
	initMusicEngine()
	// 点开全部音乐先按配置顺序重建，避免展示没有新歌单的旧合并列表
	if (id === 'all') syncAllFromCache()
	useMusicStore.setState({ browsePlaylistId: id })
	const cached = cache[id]
	if (cached) {
		useMusicStore.setState({ browseList: cached })
		// 显式点开即强制拉新（10 秒防抖）：歌单新增/删除的歌立刻同步，
		// 点全部音乐则逐个歌单拉新后重建
		void refreshPlaylist(id, true)
		return
	}
	try {
		const songs = await fetchPlaylistSongs(id)
		if (id !== 'all') lastFetchAt[id] = Date.now()
		cache[id] = songs
		useMusicStore.setState(s => ({
			counts: { ...s.counts, [id]: songs.length },
			...(s.browsePlaylistId === id ? { browseList: songs } : {})
		}))
		// 新歌单第一次拉回来，它的歌同时进全部音乐
		if (id !== 'all') syncAllFromCache()
	} catch {
		/* API 不可用时保持当前浏览列表 */
	}
}

let playAllShufflePending = false

/**
 * 小圆入口播放：切到「全部音乐」+ 随机模式再播。
 * 暂停恢复时当前歌在全部音乐里则定位到它继续播，不打断、不重置进度；
 * 没有当前歌（或不在全部音乐里）则从全部音乐随机起一首。
 */
export async function playAllShuffle() {
	initMusicEngine()
	// 配置新增加的歌单后台拉取合并，不阻塞起播
	void refreshMusicLibrary()
	if (!engine || playAllShufflePending || !engine.audio.paused) return
	if (engine.activePlaylistId === 'all' && engine.isShuffle) {
		engine.togglePlay()
		return
	}
	playAllShufflePending = true
	try {
		const songs = cache['all']?.length ? cache['all'] : await fetchPlaylistSongs('all')
		if (!songs.length) {
			engine.togglePlay()
			return
		}
		cache['all'] = songs
		engine.isShuffle = true
		const cur = engine.playlist[engine.currentIndex]
		const curIdx = cur && engine.audio.src ? songs.findIndex(s => songKey(s) === songKey(cur)) : -1
		if (curIdx >= 0) {
			// 只换队列并定位当前歌，不 loadSong，audio.src/进度原样保留，随后恢复播放
			engine.playlist = songs
			engine.activePlaylistId = 'all'
			engine.currentIndex = curIdx
			audioSongIndex = curIdx
			if (pendingSeek !== null) pendingSeekIndex = curIdx
			useMusicStore.setState({ browseList: songs, browsePlaylistId: 'all' })
			emit('ryuchan:music:playlistchange')
			engine.audio.play().catch(() => {})
		} else {
			setPlaylist(songs, 'all', Math.floor(Math.random() * songs.length), true)
		}
		syncStore()
		emit('ryuchan:music:controlchange')
		persist(true)
	} catch {
		engine.togglePlay()
	} finally {
		playAllShufflePending = false
	}
}

/** 点击浏览列表里的具体歌曲：该歌单成为播放队列并播放这首 */
export function playBrowseSong(index: number) {
	initMusicEngine()
	const { browseList, browsePlaylistId } = useMusicStore.getState()
	if (!browseList[index]) return
	setPlaylist(browseList, browsePlaylistId, index, true)
}

/** 全网搜索：结果只进浏览列表，点歌才播放 */
export async function apiSearch(query: string) {
	initMusicEngine()
	try {
		const songs = await fetchSongs('search', query)
		if (songs.length > 0) useMusicStore.setState({ browseList: songs, browsePlaylistId: 'search' })
	} catch {
		/* ignore */
	}
}

/**
 * 拖拽排序浏览列表：浏览的正是播放队列时同步引擎队列（当前歌曲索引随之调整，
 * 不打断播放）；浏览其他歌单时只调整该歌单的缓存顺序，点歌后按新顺序成为队列。
 */
export function reorderBrowseList(fromIndex: number, toIndex: number) {
	initMusicEngine()
	const { browseList, browsePlaylistId, playlistId } = useMusicStore.getState()
	if (fromIndex === toIndex || !browseList[fromIndex]) return
	if (engine && browsePlaylistId === playlistId) {
		engine.reorderPlaylist(fromIndex, toIndex)
		const songs = [...engine.playlist]
		cache[browsePlaylistId] = songs
		useMusicStore.setState({ browseList: songs })
		// 单歌单内拖拽顺序同步进全部音乐对应段（全部音乐本身拖拽只动它自己）
		if (browsePlaylistId !== 'all' && browsePlaylistId !== 'search') syncAllFromCache()
		return
	}
	const songs = [...browseList]
	const [moved] = songs.splice(fromIndex, 1)
	songs.splice(toIndex, 0, moved)
	cache[browsePlaylistId] = songs
	useMusicStore.setState({ browseList: songs })
	if (browsePlaylistId !== 'all' && browsePlaylistId !== 'search') syncAllFromCache()
}

export function getMusicEngine(): MusicEngine | null {
	return engine
}


/** 系统媒体通知（锁屏/通知栏）：歌名、歌手、封面 + 播放控制 */
let mediaSessionToken = 0
// 已预加载成功的封面缓存：播放中每 5 秒重申 metadata 时直接带封面设，
// 不再先降级成无封面版，避免系统媒体控件闪烁/反复抓图
let loadedArtwork: { key: string; src: string; sizes: string } | null = null
function updateMediaSession(song: AppleMusicSong | undefined) {
	if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !song) return
	const token = ++mediaSessionToken
	const base = {
		title: song.title || '未知歌曲',
		artist: song.artist || '未知歌手',
		album: 'Xiaozhang · 音乐'
	}
	const artworkKey = `${base.title}|${base.artist}|${song.cover || ''}`
	try {
		if (loadedArtwork?.key === artworkKey) {
			navigator.mediaSession.metadata = new MediaMetadata({
				...base,
				artwork: [{ src: loadedArtwork.src, sizes: loadedArtwork.sizes, type: 'image/jpeg' }]
			})
		} else {
			// 先只设最小 metadata：封面是跨域大图（网易 1400px），Windows GSMTC
			// 抓图失败/尺寸对不上时会整组丢弃回退页面标题，iOS 宽容所以手机正常
			navigator.mediaSession.metadata = new MediaMetadata(base)
		}
		console.debug('[music:media-session] metadata set', {
			title: navigator.mediaSession.metadata?.title,
			artist: navigator.mediaSession.metadata?.artist,
			artwork: navigator.mediaSession.metadata?.artwork?.length ?? 0,
			playbackState: navigator.mediaSession.playbackState,
			documentTitle: document.title
		})
	} catch (err) {
		console.debug('[music:media-session] metadata set failed', err)
		return
	}
	if (!song.cover || loadedArtwork?.key === artworkKey) return
	// 网易封面用 CDN 缩略参数拿 512 图，声明尺寸与实际一致；QQ 封面本身 300
	const isNeteaseCover = song.cover.includes('music.126.net')
	const src = isNeteaseCover ? `${song.cover.split('?')[0]}?param=512y512` : song.cover
	const sizes = isNeteaseCover ? '512x512' : '300x300'
	const img = new Image()
	img.onload = () => {
		loadedArtwork = { key: artworkKey, src, sizes }
		if (token !== mediaSessionToken) return // 已切歌，只留缓存不覆盖新歌
		try {
			navigator.mediaSession.metadata = new MediaMetadata({
				...base,
				artwork: [{ src, sizes, type: 'image/jpeg' }]
			})
			console.debug('[music:media-session] metadata artwork upgraded', { title: base.title, src })
		} catch (err) {
			console.debug('[music:media-session] metadata artwork set failed', err)
		}
	}
	img.onerror = () => console.debug('[music:media-session] artwork preload failed', { title: base.title, src })
	img.src = src
}

/**
 * 播放中把 document.title 同步为「歌名 - 歌手」：桌面 Chrome 媒体会话
 * 没认 metadata 时回退显示页面标题，同步后回退值也是歌名。暂停/离页恢复原标题。
 * 路由切换时框架会改标题：发现当前标题不是我们设的，就把它记为新的原标题再覆盖。
 */
let originalDocumentTitle: string | null = null
let appliedDocumentTitle: string | null = null
function syncDocumentTitle(song: AppleMusicSong | undefined) {
	if (typeof document === 'undefined' || !song) return
	if (document.title !== appliedDocumentTitle) originalDocumentTitle = document.title
	appliedDocumentTitle = `${song.title || '未知歌曲'} - ${song.artist || '未知歌手'}`
	if (document.title !== appliedDocumentTitle) {
		document.title = appliedDocumentTitle
		console.debug('[music:media-session] document.title synced', { title: appliedDocumentTitle, original: originalDocumentTitle })
	}
}
function restoreDocumentTitle() {
	if (typeof document === 'undefined' || appliedDocumentTitle === null) return
	if (document.title === appliedDocumentTitle && originalDocumentTitle !== null) {
		document.title = originalDocumentTitle
		console.debug('[music:media-session] document.title restored', { title: originalDocumentTitle })
	}
	appliedDocumentTitle = null
}

/** 桌面 Chrome 靠 playbackState + positionState 维持系统媒体会话（MPRIS/GSMTC），缺了会回退页面标题 */
function syncMediaSessionState(audio: HTMLAudioElement) {
	if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
	try {
		navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'
		if (Number.isFinite(audio.duration) && audio.duration > 0) {
			navigator.mediaSession.setPositionState({
				duration: audio.duration,
				playbackRate: audio.playbackRate,
				position: Math.min(audio.currentTime, audio.duration)
			})
		}
		console.debug('[music:media-session] state synced', {
			playbackState: navigator.mediaSession.playbackState,
			metadataTitle: navigator.mediaSession.metadata?.title ?? null,
			paused: audio.paused,
			currentTime: Math.round(audio.currentTime),
			duration: Number.isFinite(audio.duration) ? Math.round(audio.duration) : null
		})
	} catch (err) {
		console.debug('[music:media-session] state sync failed', err)
	}
}

function setupMediaSessionHandlers(eng: MusicEngine) {
	if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
	const ms = navigator.mediaSession
	ms.setActionHandler('play', () => eng.togglePlay())
	ms.setActionHandler('pause', () => eng.togglePlay())
	ms.setActionHandler('previoustrack', () => eng.prevSong())
	ms.setActionHandler('nexttrack', () => eng.nextSong())
	ms.setActionHandler('seekto', details => {
		if (details.seekTime != null) eng.audio.currentTime = details.seekTime
	})
	ms.setActionHandler('seekbackward', details => {
		eng.audio.currentTime = Math.max(0, eng.audio.currentTime - (details.seekOffset ?? 10))
	})
	ms.setActionHandler('seekforward', details => {
		eng.audio.currentTime = Math.min(eng.audio.duration || Infinity, eng.audio.currentTime + (details.seekOffset ?? 10))
	})
	ms.setActionHandler('stop', () => eng.audio.pause())
}

/** 在 Layout 里调用一次；重复调用无副作用 */
export function initMusicEngine() {
	if (engine || typeof window === 'undefined') return

	const audio = new Audio()
	audio.preload = 'metadata'
	audio.style.display = 'none'
	document.body.appendChild(audio)
	let loadToken = 0
	let currentRawUrl = ''
	let consecutiveFailures = 0

	const eng: MusicEngine = {
		playlist: [],
		currentIndex: 0,
		isPlaying: false,
		isShuffle: false,
		repeatMode: 'all',
		activePlaylistId: DEFAULT_PLAYLIST_ID,
		audio,
		loadSong(index, autoPlay = true) {
			const song = eng.playlist[index]
			if (!song) return
			// 已在播同一首：不重置进度（QQ 歌曲 audio.src 是解析后的真实地址，按原始 url 判断）
			if (eng.currentIndex === index && currentRawUrl === (song.url || song.songmid || '') && audio.src && !audio.paused) {
				syncDocumentTitle(song)
				syncStore()
				return
			}
			// 恢复 seek 还没落下就切到别的歌：放弃待恢复进度，别 seek 进新歌
			if (pendingSeek !== null && index !== pendingSeekIndex) {
				pendingSeek = null
				pendingSeekIndex = -1
			}
			eng.currentIndex = index
			currentRawUrl = song.url || song.songmid || ''
			updateMediaSession(song)
			// 切歌即同步标题（桌面媒体控件回退页面标题时也显示歌名）；恢复定位不自动播放则不占用标题
			if (autoPlay) syncDocumentTitle(song)
			else restoreDocumentTitle()
			syncStore()
			emit('ryuchan:music:songchange')
			persist(true)
			const token = ++loadToken
			resolveSongUrl(song)
				.then(url => {
					if (token !== loadToken) return // 解析期间已切歌，丢弃
					consecutiveFailures = 0
					if (audio.src !== url) audio.src = url
					audioSongIndex = index
					if (autoPlay) audio.play().catch(() => { if (token === loadToken) restoreDocumentTitle() })
					syncStore()
				})
				.catch(err => {
					if (token !== loadToken) return
					// 恢复加载（不自动播放）失败时停在原歌原进度，不跳歌重置；点播放会重试
					if (!autoPlay) {
						syncStore()
						return
					}
					console.warn(`「${song.title}」播放失败：${err instanceof Error ? err.message : err}，跳下一首`)
					// 连续失败达到歌单长度则停，避免无限跳歌循环
					if (++consecutiveFailures >= eng.playlist.length) {
						consecutiveFailures = 0
						audio.pause()
						syncStore()
						return
					}
					eng.nextSong(true)
				})
		},
		togglePlay() {
			if (!eng.playlist.length) return
			if (audio.paused) {
				if (!audio.src) eng.loadSong(eng.currentIndex, true)
				else audio.play().catch(() => {})
			} else audio.pause()
		},
		prevSong() {
			if (!eng.playlist.length) return
			if (audio.currentTime > 3) {
				audio.currentTime = 0
				return
			}
			eng.loadSong((eng.currentIndex - 1 + eng.playlist.length) % eng.playlist.length, true)
		},
		nextSong(auto = false) {
			if (!eng.playlist.length) return
			if (auto && eng.repeatMode === 'one') {
				audio.currentTime = 0
				audio.play().catch(() => {})
				return
			}
			if (eng.isShuffle) {
				let next = Math.floor(Math.random() * eng.playlist.length)
				if (eng.playlist.length > 1 && next === eng.currentIndex) next = (next + 1) % eng.playlist.length
				eng.loadSong(next, true)
				return
			}
			const next = eng.currentIndex + 1
			if (next >= eng.playlist.length) {
				if (auto && eng.repeatMode === 'off') {
					eng.isPlaying = false
					restoreDocumentTitle()
					syncStore()
					emit('ryuchan:music:playchange')
					return
				}
				eng.loadSong(0, true)
			} else eng.loadSong(next, true)
		},
		toggleShuffle() {
			eng.isShuffle = !eng.isShuffle
			syncStore()
			emit('ryuchan:music:controlchange')
			persist(true)
		},
		toggleRepeat() {
			eng.repeatMode = eng.repeatMode === 'all' ? 'one' : eng.repeatMode === 'one' ? 'off' : 'all'
			syncStore()
			emit('ryuchan:music:controlchange')
			persist(true)
		},
		reorderPlaylist(fromIndex, toIndex) {
			const [moved] = eng.playlist.splice(fromIndex, 1)
			if (!moved) return
			eng.playlist.splice(toIndex, 0, moved)
			if (eng.currentIndex === fromIndex) eng.currentIndex = toIndex
			else if (fromIndex < eng.currentIndex && toIndex >= eng.currentIndex) eng.currentIndex -= 1
			else if (fromIndex > eng.currentIndex && toIndex <= eng.currentIndex) eng.currentIndex += 1
			if (audioSongIndex >= 0) audioSongIndex = eng.currentIndex
			if (pendingSeek !== null) pendingSeekIndex = eng.currentIndex
			syncStore()
			emit('ryuchan:music:controlchange')
			persist(true)
		}
	}
	engine = eng
	setupMediaSessionHandlers(eng)

	// 站点配置保存/预览后同会话同步：新增歌单拉取合并、删除歌单清理、
	// 顺序更改按新顺序重建全部音乐、换源的歌单失效缓存重拉。
	// 防抖合并连续编辑，避免打字改 id 时反复请求
	let configSignature = musicConfigSignature()
	let configSyncTimer: ReturnType<typeof setTimeout> | null = null
	useConfigStore.subscribe(() => {
		const signature = musicConfigSignature()
		if (signature === configSignature) return
		const prevLines = configSignature.split('\n')
		const prevServers = new Map(prevLines.slice(1).map(line => line.split(':') as [string, string]))
		const apiChanged = prevLines[0] !== signature.split('\n')[0]
		configSignature = signature
		if (configSyncTimer) clearTimeout(configSyncTimer)
		configSyncTimer = setTimeout(() => {
			if (apiChanged) {
				for (const id of Object.keys(cache)) if (id !== 'search') delete cache[id]
				for (const id of Object.keys(lastFetchAt)) delete lastFetchAt[id]
			}
			for (const pl of getPlaylists()) {
				if (pl.id !== 'all' && prevServers.has(pl.id) && prevServers.get(pl.id) !== pl.server) {
					delete cache[pl.id]
					delete lastFetchAt[pl.id]
				}
			}
			pruneRemovedPlaylists()
			syncAllFromCache()
			// 触发音乐页重渲染歌单 chips（顺序/名称变化不一定改 browseList）
			useMusicStore.setState(s => ({ counts: { ...s.counts } }))
			void refreshMusicLibrary()
		}, 800)
	})
	;(window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer = eng

	// 播放中每 5 秒重申 metadata + playbackState + 标题：桌面 Chrome 媒体会话
	// 激活时机不稳定、路由切换也会改标题，周期重申保证系统控件最终拿到歌名
	let mediaSessionTimer: ReturnType<typeof setInterval> | null = null
	const stopMediaSessionTimer = () => {
		if (mediaSessionTimer === null) return
		clearInterval(mediaSessionTimer)
		mediaSessionTimer = null
		console.debug('[music:media-session] reassert timer stopped')
	}
	const startMediaSessionTimer = () => {
		if (mediaSessionTimer !== null) return
		mediaSessionTimer = setInterval(() => {
			if (audio.paused || audio.ended) {
				stopMediaSessionTimer()
				restoreDocumentTitle()
				return
			}
			console.debug('[music:media-session] reassert tick', {
				metadataTitle: 'mediaSession' in navigator ? navigator.mediaSession.metadata?.title ?? null : null,
				documentTitle: document.title
			})
			updateMediaSession(eng.playlist[eng.currentIndex])
			syncMediaSessionState(audio)
			syncDocumentTitle(eng.playlist[eng.currentIndex])
		}, 5000)
		console.debug('[music:media-session] reassert timer started')
	}

	audio.addEventListener('play', () => {
		eng.isPlaying = true
		updateMediaSession(eng.playlist[eng.currentIndex])
		syncMediaSessionState(audio)
		syncDocumentTitle(eng.playlist[eng.currentIndex])
		startMediaSessionTimer()
		syncStore()
		emit('ryuchan:music:playchange')
	})
	// 真正出声后重申一遍：桌面 Chrome 会话激活时机晚于 play 事件
	audio.addEventListener('playing', () => {
		updateMediaSession(eng.playlist[eng.currentIndex])
		syncMediaSessionState(audio)
		syncDocumentTitle(eng.playlist[eng.currentIndex])
		startMediaSessionTimer()
	})
	audio.addEventListener('pause', () => {
		eng.isPlaying = false
		stopMediaSessionTimer()
		syncMediaSessionState(audio)
		restoreDocumentTitle()
		syncStore()
		emit('ryuchan:music:playchange')
		persist(true)
	})
	audio.addEventListener('ended', () => eng.nextSong(true))
	audio.addEventListener('timeupdate', () => {
		useMusicStore.setState({ time: audio.currentTime })
		persist()
	})
	audio.addEventListener('seeked', () => syncMediaSessionState(audio))
	audio.addEventListener('ratechange', () => syncMediaSessionState(audio))
	audio.addEventListener('loadedmetadata', () => {
		syncMediaSessionState(audio)
		if (Number.isFinite(audio.duration)) useMusicStore.setState({ duration: audio.duration })
		if (pendingSeek !== null && pendingSeekIndex === eng.currentIndex && Number.isFinite(audio.duration)) {
			audio.currentTime = Math.min(pendingSeek, Math.max(audio.duration - 1, 0))
			useMusicStore.setState({ time: audio.currentTime })
			pendingSeek = null
			pendingSeekIndex = -1
			// seek 落地立刻存回，紧接着再刷新/登录回跳也不会丢进度
			persist(true)
		}
	})
	audio.addEventListener('volumechange', () => {
		syncStore()
		persist(true)
	})
	window.addEventListener('beforeunload', () => {
		stopMediaSessionTimer()
		restoreDocumentTitle()
		persist(true)
	})
	// iOS Safari 跳转外部登录时 beforeunload 不可靠，pagehide 才是必达的离页事件
	window.addEventListener('pagehide', () => {
		stopMediaSessionTimer()
		restoreDocumentTitle()
		persist(true)
	})
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') persist(true)
	})

	// 恢复上次状态：歌单/歌曲/进度/音量/随机/循环，恢复为暂停待播
	const saved = readPersisted()
	if (saved) {
		eng.isShuffle = !!saved.shuffle
		eng.repeatMode = saved.repeat ?? 'all'
		if (typeof saved.volume === 'number') audio.volume = Math.min(1, Math.max(0, saved.volume))
		if (saved.time > 0) {
			pendingSeek = saved.time
			pendingSeekIndex = saved.currentIndex || 0
		}
		useMusicStore.setState({ time: saved.time || 0, ...(saved.duration ? { duration: saved.duration } : {}) })
	}

	/** 恢复定位：优先按歌曲标识找（歌单增删后 index 会漂移），找不到再用存的 index */
	const restoreIndex = (songs: AppleMusicSong[]) => {
		if (saved?.songKey) {
			const idx = songs.findIndex(s => songKey(s) === saved.songKey)
			if (idx >= 0) return idx
		}
		return saved?.currentIndex || 0
	}
	const restorePlaylist = (songs: AppleMusicSong[], id: string) => {
		const idx = restoreIndex(songs)
		if (pendingSeek !== null) pendingSeekIndex = idx
		setPlaylist(songs, id, idx, false)
	}

	void (async () => {
		// 1) 静态快照秒开
		await loadStaticSnapshot()
		if (saved?.playlistId === 'search' && saved.searchList?.length) {
			restorePlaylist(saved.searchList, 'search')
		} else {
			const id = saved?.playlistId && getPlaylists().some(p => p.id === saved.playlistId) ? saved.playlistId : DEFAULT_PLAYLIST_ID
			if (cache[id]?.length) {
				restorePlaylist(cache[id], id)
			} else {
				try {
					const songs = await fetchPlaylistSongs(id)
					cache[id] = songs
					useMusicStore.setState(s => ({ counts: { ...s.counts, [id]: songs.length } }))
					restorePlaylist(songs, id)
				} catch {
					/* API 不可用时保持空列表 */
				}
			}
		}
		useMusicStore.setState({ ready: true })
		// 2) 后台逐个调 API 刷新，检测到变化（新歌增加等）增量更新，不打断播放
		await refreshMusicLibrary()
	})()
}
