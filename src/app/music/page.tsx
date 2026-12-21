'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'

const AppleMusicPlayer = dynamic(() => import('@/components/music/AppleMusicPlayer'), { ssr: false })
import type { AppleMusicPlaylist, AppleMusicSong } from '@/components/music/lrc'
import '@/components/music/music.css'

const API = 'https://music.kobari.de5.net/api'
const DEFAULT_PLAYLIST_ID = '3197517896'

const PLAYLISTS: AppleMusicPlaylist[] = [
	{ id: '10116198879', name: '我的喜欢' },
	{ id: '3197517896', name: '网易云精选' },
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

type ApiSong = { title: string; author: string; pic: string; url: string; lrc: string }

interface MusicEngine {
	playlist: AppleMusicSong[]
	currentIndex: number
	isPlaying: boolean
	isShuffle: boolean
	repeatMode: 'all' | 'one' | 'off'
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

async function fetchSongs(type: 'playlist' | 'search', id: string): Promise<AppleMusicSong[]> {
	const res = await fetch(`${API}?server=netease&type=${type}&id=${encodeURIComponent(id)}`)
	if (!res.ok) throw new Error(String(res.status))
	const data = (await res.json()) as ApiSong[]
	if (!Array.isArray(data)) return []
	return data.map(s => ({
		title: s.title,
		artist: s.author,
		cover: s.pic?.replace(/^http:\/\//, 'https://') ?? '',
		url: s.url,
		lrc: s.lrc
	}))
}

function emit(name: string) {
	window.dispatchEvent(new Event(name))
}

export default function MusicPage() {
	const router = useRouter()
	const [list, setList] = useState<AppleMusicSong[]>([])
	const engineRef = useRef<MusicEngine | null>(null)
	const cacheRef = useRef<Record<string, AppleMusicSong[]>>({})

	const setPlaylist = useCallback((songs: AppleMusicSong[], playlistId: string, autoPlayFirst = false) => {
		const eng = engineRef.current
		if (!eng) return
		eng.playlist = songs
		eng.activePlaylistId = playlistId
		eng.currentIndex = 0
		setList(songs)
		if (songs.length > 0) eng.loadSong(0, autoPlayFirst)
		emit('ryuchan:music:playlistchange')
		emit('ryuchan:music:songchange')
	}, [])

	const loadPlaylist = useCallback(
		async (id: string, autoPlayFirst = false) => {
			const cached = cacheRef.current[id]
			if (cached) {
				setPlaylist(cached, id, autoPlayFirst)
				return
			}
			try {
				const songs = await fetchSongs('playlist', id)
				cacheRef.current[id] = songs
				setPlaylist(songs, id, autoPlayFirst)
			} catch {
				/* API 不可用时保持当前列表 */
			}
		},
		[setPlaylist]
	)

	const apiSearch = useCallback(
		async (query: string) => {
			try {
				const songs = await fetchSongs('search', query)
				if (songs.length > 0) setPlaylist(songs, 'search', true)
			} catch {
				/* ignore */
			}
		},
		[setPlaylist]
	)

	useEffect(() => {
		const audio = new Audio()
		audio.preload = 'metadata'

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
				eng.currentIndex = index
				if (audio.src !== song.url) audio.src = song.url
				if (autoPlay) audio.play().catch(() => {})
				emit('ryuchan:music:songchange')
			},
			togglePlay() {
				if (!eng.playlist.length) return
				if (audio.paused) {
					if (!audio.src) eng.loadSong(eng.currentIndex, true)
					else audio.play().catch(() => {})
				} else {
					audio.pause()
				}
			},
			prevSong() {
				if (!eng.playlist.length) return
				if (audio.currentTime > 3) {
					audio.currentTime = 0
					return
				}
				const prev = (eng.currentIndex - 1 + eng.playlist.length) % eng.playlist.length
				eng.loadSong(prev, true)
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
						emit('ryuchan:music:playchange')
						return
					}
					eng.loadSong(0, true)
				} else {
					eng.loadSong(next, true)
				}
			},
			toggleShuffle() {
				eng.isShuffle = !eng.isShuffle
				emit('ryuchan:music:controlchange')
			},
			toggleRepeat() {
				eng.repeatMode = eng.repeatMode === 'all' ? 'one' : eng.repeatMode === 'one' ? 'off' : 'all'
				emit('ryuchan:music:controlchange')
			},
			reorderPlaylist(fromIndex, toIndex) {
				const [moved] = eng.playlist.splice(fromIndex, 1)
				if (!moved) return
				eng.playlist.splice(toIndex, 0, moved)
				if (eng.currentIndex === fromIndex) eng.currentIndex = toIndex
				else if (fromIndex < eng.currentIndex && toIndex >= eng.currentIndex) eng.currentIndex -= 1
				else if (fromIndex > eng.currentIndex && toIndex <= eng.currentIndex) eng.currentIndex += 1
				emit('ryuchan:music:controlchange')
			}
		}

		const onPlay = () => {
			eng.isPlaying = true
			emit('ryuchan:music:playchange')
		}
		const onPause = () => {
			eng.isPlaying = false
			emit('ryuchan:music:playchange')
		}
		const onEnded = () => eng.nextSong(true)
		audio.addEventListener('play', onPlay)
		audio.addEventListener('pause', onPause)
		audio.addEventListener('ended', onEnded)

		engineRef.current = eng
		;(window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer = eng

		void loadPlaylist(DEFAULT_PLAYLIST_ID)

		return () => {
			audio.removeEventListener('play', onPlay)
			audio.removeEventListener('pause', onPause)
			audio.removeEventListener('ended', onEnded)
			audio.pause()
			audio.removeAttribute('src')
			delete (window as unknown as { globalMusicPlayer?: MusicEngine }).globalMusicPlayer
			engineRef.current = null
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	return (
		<AppleMusicPlayer
			list={list}
			playlists={PLAYLISTS}
			playlistCounts={{}}
			playlistSongs={{}}
			onClose={() => router.push('/')}
			onSelectPlaylist={id => void loadPlaylist(id, true)}
			onApiSearch={q => void apiSearch(q)}
		/>
	)
}
